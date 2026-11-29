package documentor.modelo.persistencia;

import documentor.modelo.CuadernoEstudio;
import documentor.modelo.ia.JsonSimple;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Persistencia local de los cuadernos (Sprint 5 · v1.2). Cada cuaderno se guarda en
 * {@code <carpeta>/<id>.json} y un índice rápido {@code indice.json} permite listar sin
 * abrir todos los archivos. La carpeta predeterminada es {@code ~/.documentor/cuadernos/}.
 *
 * <p>Las escrituras son atómicas (archivo temporal + renombrado), así que un cierre a
 * medias no deja un cuaderno corrupto. Si el índice falta o está dañado se reconstruye
 * leyendo los cuadernos. Los métodos están sincronizados porque el Controlador los llama
 * desde un {@code SwingWorker}; nunca deben llamarse desde el EDT.</p>
 *
 * <p>Tarea DM-85 · área asignada: Brian Alexis Godínez Cruz (BG).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class AlmacenLocalJson {

    /** Nombre del índice dentro de la carpeta de cuadernos. */
    public static final String NOMBRE_INDICE = "indice.json";
    private static final int VERSION_INDICE = 1;
    private static final String EXTENSION = ".json";

    private final File carpeta;

    public AlmacenLocalJson(File carpeta) {
        if (carpeta == null) {
            throw new IllegalArgumentException("La carpeta de cuadernos no puede ser nula.");
        }
        this.carpeta = carpeta;
    }

    /** Almacén en {@code ~/.documentor/cuadernos/}. */
    public static AlmacenLocalJson enCarpetaPredeterminada() {
        return new AlmacenLocalJson(new File(new File(System.getProperty("user.home"), ".documentor"), "cuadernos"));
    }

    public File getCarpeta() {
        return carpeta;
    }

    // ------------------------------------------------------------------ Operaciones

    /** Cuadernos guardados, del más reciente al más antiguo. */
    public synchronized List<ResumenCuaderno> listar() throws IOException {
        List<ResumenCuaderno> indice = leerIndice();
        if (indice == null) {
            indice = reconstruirIndice();
        }
        return Collections.unmodifiableList(indice);
    }

    /**
     * @throws IOException si el cuaderno no existe o su archivo está dañado
     */
    public synchronized CuadernoEstudio cargar(String id) throws IOException {
        File archivo = archivoDe(id);
        if (!archivo.isFile()) {
            throw new IOException("No se encontró el cuaderno " + id + ".");
        }
        try {
            CuadernoEstudio cuaderno = ConvertidorCuaderno.desdeMapa(JsonSimple.parsear(leer(archivo)));
            if (!cuaderno.getId().equals(id)) {
                throw new IOException("El archivo " + archivo.getName() + " pertenece a otro cuaderno.");
            }
            return cuaderno;
        } catch (IllegalArgumentException e) {
            throw new IOException("El cuaderno " + archivo.getName() + " está dañado: " + e.getMessage(), e);
        }
    }

    /** Marca el cuaderno como actualizado, lo escribe y actualiza el índice. */
    public synchronized void guardar(CuadernoEstudio cuaderno) throws IOException {
        cuaderno.marcarActualizado();
        asegurarCarpeta();
        escribirAtomico(archivoDe(cuaderno.getId()),
                JsonSimple.serializar(ConvertidorCuaderno.aMapa(cuaderno), true));

        List<ResumenCuaderno> indice = indiceEditable();
        quitarDelIndice(indice, cuaderno.getId());
        indice.add(ResumenCuaderno.de(cuaderno));
        escribirIndice(indice);
    }

    /** Borra el cuaderno; no falla si ya no existía. */
    public synchronized void eliminar(String id) throws IOException {
        File archivo = archivoDe(id);
        Files.deleteIfExists(archivo.toPath());
        List<ResumenCuaderno> indice = indiceEditable();
        if (quitarDelIndice(indice, id)) {
            escribirIndice(indice);
        }
    }

    public synchronized CuadernoEstudio renombrar(String id, String nuevoTitulo) throws IOException {
        CuadernoEstudio cuaderno = cargar(id);
        cuaderno.setTitulo(nuevoTitulo);
        guardar(cuaderno);
        return cuaderno;
    }

    /**
     * Búsqueda por título, fuentes y contenido. Primero revisa el índice y solo abre los
     * cuadernos cuyo título no coincide.
     */
    public synchronized List<ResumenCuaderno> buscar(String consulta) throws IOException {
        List<ResumenCuaderno> todos = listar();
        if (consulta == null || consulta.trim().isEmpty()) {
            return todos;
        }
        String buscado = consulta.trim().toLowerCase();
        List<ResumenCuaderno> encontrados = new ArrayList<>();
        for (ResumenCuaderno resumen : todos) {
            if (resumen.getTitulo().toLowerCase().contains(buscado)
                    || resumen.getResumenFuentes().toLowerCase().contains(buscado)) {
                encontrados.add(resumen);
                continue;
            }
            try {
                if (cargar(resumen.getId()).contiene(buscado)) {
                    encontrados.add(resumen);
                }
            } catch (IOException ignorado) {
                // cuaderno dañado: no aparece en la búsqueda, pero sí en la lista
            }
        }
        return encontrados;
    }

    /** Vuelve a crear {@code indice.json} leyendo cada cuaderno de la carpeta. */
    public synchronized List<ResumenCuaderno> reconstruirIndice() throws IOException {
        List<ResumenCuaderno> indice = new ArrayList<>();
        File[] archivos = carpeta.listFiles();
        if (archivos != null) {
            for (File archivo : archivos) {
                String nombre = archivo.getName();
                if (!archivo.isFile() || !nombre.endsWith(EXTENSION) || nombre.equals(NOMBRE_INDICE)) {
                    continue;
                }
                String id = nombre.substring(0, nombre.length() - EXTENSION.length());
                if (!CuadernoEstudio.esIdValido(id)) {
                    continue;
                }
                try {
                    indice.add(ResumenCuaderno.de(cargar(id)));
                } catch (IOException ignorado) {
                    // archivo dañado: se deja en disco para no perderlo, pero no se lista
                }
            }
        }
        if (carpeta.isDirectory()) {
            escribirIndice(indice);
        }
        ordenar(indice);
        return indice;
    }

    // ------------------------------------------------------------------ Índice

    private List<ResumenCuaderno> indiceEditable() throws IOException {
        List<ResumenCuaderno> indice = leerIndice();
        return indice == null ? reconstruirIndice() : indice;
    }

    /** @return el índice, o {@code null} si no existe o está dañado */
    private List<ResumenCuaderno> leerIndice() {
        File archivo = new File(carpeta, NOMBRE_INDICE);
        if (!archivo.isFile()) {
            return null;
        }
        try {
            Map<String, Object> raiz = ConvertidorCuaderno.comoMapa(JsonSimple.parsear(leer(archivo)));
            if (raiz == null) {
                return null;
            }
            List<ResumenCuaderno> indice = new ArrayList<>();
            for (Object elemento : ConvertidorCuaderno.comoLista(raiz.get("cuadernos"))) {
                Map<String, Object> mapa = ConvertidorCuaderno.comoMapa(elemento);
                String id = mapa == null ? null : ConvertidorCuaderno.texto(mapa.get("id"));
                if (!CuadernoEstudio.esIdValido(id) || !archivoDe(id).isFile()) {
                    continue;
                }
                indice.add(new ResumenCuaderno(id, ConvertidorCuaderno.texto(mapa.get("titulo")),
                        ConvertidorCuaderno.leerFecha(mapa.get("actualizadoEn"), 0L),
                        ConvertidorCuaderno.texto(mapa.get("resumenFuentes")),
                        ConvertidorCuaderno.entero(mapa.get("flashcards"), 0),
                        ConvertidorCuaderno.entero(mapa.get("preguntas"), 0)));
            }
            ordenar(indice);
            return indice;
        } catch (IOException | IllegalArgumentException e) {
            return null;
        }
    }

    private void escribirIndice(List<ResumenCuaderno> indice) throws IOException {
        ordenar(indice);
        List<Object> cuadernos = new ArrayList<>();
        for (ResumenCuaderno resumen : indice) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("id", resumen.getId());
            mapa.put("titulo", resumen.getTitulo());
            mapa.put("actualizadoEn", ConvertidorCuaderno.fecha(resumen.getActualizadoEn()));
            mapa.put("resumenFuentes", resumen.getResumenFuentes());
            mapa.put("flashcards", resumen.getTotalFlashcards());
            mapa.put("preguntas", resumen.getTotalPreguntas());
            cuadernos.add(mapa);
        }
        Map<String, Object> raiz = new LinkedHashMap<>();
        raiz.put("version", VERSION_INDICE);
        raiz.put("cuadernos", cuadernos);
        asegurarCarpeta();
        escribirAtomico(new File(carpeta, NOMBRE_INDICE), JsonSimple.serializar(raiz, true));
    }

    private static boolean quitarDelIndice(List<ResumenCuaderno> indice, String id) {
        boolean quitado = false;
        for (int i = indice.size() - 1; i >= 0; i--) {
            if (indice.get(i).getId().equals(id)) {
                indice.remove(i);
                quitado = true;
            }
        }
        return quitado;
    }

    private static void ordenar(List<ResumenCuaderno> indice) {
        Collections.sort(indice, new Comparator<ResumenCuaderno>() {
            @Override
            public int compare(ResumenCuaderno a, ResumenCuaderno b) {
                return Long.compare(b.getActualizadoEn(), a.getActualizadoEn());
            }
        });
    }

    // ------------------------------------------------------------------ Archivos

    private File archivoDe(String id) {
        if (!CuadernoEstudio.esIdValido(id)) {
            throw new IllegalArgumentException("Identificador de cuaderno inválido: " + id);
        }
        return new File(carpeta, id + EXTENSION);
    }

    private void asegurarCarpeta() throws IOException {
        if (!carpeta.isDirectory() && !carpeta.mkdirs() && !carpeta.isDirectory()) {
            throw new IOException("No se pudo crear la carpeta " + carpeta.getAbsolutePath());
        }
    }

    private static String leer(File archivo) throws IOException {
        return new String(Files.readAllBytes(archivo.toPath()), StandardCharsets.UTF_8);
    }

    private static void escribirAtomico(File destino, String contenido) throws IOException {
        Path temporal = new File(destino.getParentFile(), destino.getName() + ".tmp").toPath();
        Files.write(temporal, contenido.getBytes(StandardCharsets.UTF_8));
        try {
            Files.move(temporal, destino.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(temporal, destino.toPath(), StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
