package documentor.modelo;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Cuaderno de estudio (Sprint 5 · v1.2): todo lo que el usuario estudia sobre un tema
 * y que debe sobrevivir al cerrar la aplicación. Reúne las fuentes (documento principal
 * y PDF de contexto), el material generado (flashcards, examen, mapa mental e infografía)
 * y el historial de intentos del examen.
 *
 * <p>Es la parte persistente; la navegación (tarjeta actual, pregunta actual, modo de
 * pantalla) sigue en {@link SesionEstudio}. No conoce nada de Swing ni de archivos JSON:
 * la conversión la hace {@code documentor.modelo.persistencia.ConvertidorCuaderno}.</p>
 *
 * <p>Tarea DM-84 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class CuadernoEstudio {

    /** Versión del formato del archivo {@code <id>.json}. */
    public static final int VERSION_FORMATO = 1;
    /** Longitud máxima del título. */
    public static final int MAXIMO_TITULO = 120;

    private final String id;
    private String titulo;
    private final long creadoEn;
    private long actualizadoEn;

    private String nombreDocumento;
    private String rutaDocumento;
    private String textoDocumento = "";

    private final List<ReferenciaContexto> listaContextos = new ArrayList<>();
    private final List<Flashcard> listaFlashcards = new ArrayList<>();
    private final List<PreguntaExamen> listaPreguntas = new ArrayList<>();
    private Map<String, Object> mapaMental;
    private Map<String, Object> infografia;
    private final List<IntentoExamen> listaIntentos = new ArrayList<>();

    /**
     * Reconstruye un cuaderno existente (lo usa la persistencia).
     * @param id identificador; solo letras, dígitos y guiones
     */
    public CuadernoEstudio(String id, String titulo, long creadoEn, long actualizadoEn) {
        this.id = validarId(id);
        setTitulo(titulo);
        this.creadoEn = creadoEn;
        this.actualizadoEn = actualizadoEn;
    }

    /** Crea un cuaderno vacío con un identificador nuevo. */
    public static CuadernoEstudio crearNuevo(String titulo) {
        long ahora = System.currentTimeMillis();
        return new CuadernoEstudio(UUID.randomUUID().toString(), titulo, ahora, ahora);
    }

    /** Un id válido sirve como nombre de archivo sin riesgo de salir de la carpeta. */
    public static boolean esIdValido(String id) {
        return id != null && id.matches("[A-Za-z0-9-]{1,64}");
    }

    private static String validarId(String id) {
        if (!esIdValido(id)) {
            throw new IllegalArgumentException("Identificador de cuaderno inválido: " + id);
        }
        return id;
    }

    // ------------------------------------------------------------------ Datos generales

    public String getId() {
        return id;
    }

    public String getTitulo() {
        return titulo;
    }

    /** Cambia el título (se recorta a {@link #MAXIMO_TITULO} caracteres). */
    public final void setTitulo(String titulo) {
        if (titulo == null || titulo.trim().isEmpty()) {
            throw new IllegalArgumentException("El título del cuaderno no puede estar vacío.");
        }
        String limpio = titulo.trim().replaceAll("\\s+", " ");
        this.titulo = limpio.length() > MAXIMO_TITULO ? limpio.substring(0, MAXIMO_TITULO) : limpio;
    }

    public long getCreadoEn() {
        return creadoEn;
    }

    public long getActualizadoEn() {
        return actualizadoEn;
    }

    /** Registra que hubo un cambio; el almacén lo llama antes de guardar. */
    public void marcarActualizado() {
        actualizadoEn = Math.max(System.currentTimeMillis(), actualizadoEn + 1);
    }

    // ------------------------------------------------------------------ Fuentes

    /** Guarda el documento principal (su texto se conserva aunque el archivo se mueva). */
    public void setDocumento(Documento documento) {
        if (documento == null) {
            nombreDocumento = null;
            rutaDocumento = null;
            textoDocumento = "";
            return;
        }
        nombreDocumento = documento.getNombreArchivo();
        File origen = documento.getArchivoOrigen();
        rutaDocumento = origen == null ? null : origen.getAbsolutePath();
        textoDocumento = documento.getContenido();
    }

    /** Restaura el documento tal como estaba guardado (lo usa la persistencia). */
    public void restaurarDocumento(String nombre, String ruta, String texto) {
        nombreDocumento = nombre;
        rutaDocumento = ruta;
        textoDocumento = texto == null ? "" : texto;
    }

    /** Documento principal, o {@code null} si el cuaderno no tiene uno. */
    public Documento getDocumento() {
        if (nombreDocumento == null) {
            return null;
        }
        return new Documento(nombreDocumento, textoDocumento, rutaDocumento == null ? null : new File(rutaDocumento));
    }

    public String getNombreDocumento() {
        return nombreDocumento;
    }

    public String getRutaDocumento() {
        return rutaDocumento;
    }

    public String getTextoDocumento() {
        return textoDocumento;
    }

    public void agregarContexto(ReferenciaContexto referencia) {
        if (referencia == null) {
            throw new IllegalArgumentException("La referencia de contexto no puede ser nula.");
        }
        for (ReferenciaContexto existente : listaContextos) {
            if (existente.getRuta().equals(referencia.getRuta())) {
                return;
            }
        }
        listaContextos.add(referencia);
    }

    /** Reemplaza las referencias por las de los PDF que hay en la sesión. */
    public void reemplazarContextos(List<ArchivoContexto> contextos) {
        listaContextos.clear();
        for (ArchivoContexto contexto : contextos) {
            agregarContexto(ReferenciaContexto.desde(contexto));
        }
    }

    public void quitarContexto(int indice) {
        if (indice >= 0 && indice < listaContextos.size()) {
            listaContextos.remove(indice);
        }
    }

    public List<ReferenciaContexto> getContextos() {
        return Collections.unmodifiableList(listaContextos);
    }

    /** Texto corto para listas e índices, p. ej. «apuntes.pdf + 2 PDF». */
    public String getResumenFuentes() {
        int pdf = listaContextos.size();
        if (nombreDocumento == null) {
            return pdf == 0 ? "Sin fuentes" : pdf + " PDF de contexto";
        }
        return pdf == 0 ? nombreDocumento : nombreDocumento + " + " + pdf + " PDF";
    }

    // ------------------------------------------------------------------ Material generado

    public void reemplazarFlashcards(List<Flashcard> flashcards) {
        listaFlashcards.clear();
        if (flashcards != null) {
            listaFlashcards.addAll(flashcards);
        }
    }

    public List<Flashcard> getFlashcards() {
        return Collections.unmodifiableList(listaFlashcards);
    }

    public void reemplazarPreguntas(List<PreguntaExamen> preguntas) {
        listaPreguntas.clear();
        if (preguntas != null) {
            listaPreguntas.addAll(preguntas);
        }
    }

    public List<PreguntaExamen> getPreguntas() {
        return Collections.unmodifiableList(listaPreguntas);
    }

    /**
     * Mapa mental con el contrato de DM-92 ({@code titulo}, {@code ramas[].titulo},
     * {@code ramas[].subramas[].titulo/detalle}), o {@code null} si aún no se genera.
     */
    public Map<String, Object> getMapaMental() {
        return mapaMental == null ? null : Collections.unmodifiableMap(mapaMental);
    }

    public void setMapaMental(Map<String, Object> mapaMental) {
        this.mapaMental = mapaMental == null ? null : new LinkedHashMap<>(mapaMental);
    }

    /**
     * Infografía con el contrato de DM-92 ({@code titulo}, {@code subtitulo},
     * {@code datosClave[]}, {@code secciones[]}, {@code conclusion}), o {@code null}.
     */
    public Map<String, Object> getInfografia() {
        return infografia == null ? null : Collections.unmodifiableMap(infografia);
    }

    public void setInfografia(Map<String, Object> infografia) {
        this.infografia = infografia == null ? null : new LinkedHashMap<>(infografia);
    }

    // ------------------------------------------------------------------ Historial del examen

    /** Registra un intento terminado del examen y lo devuelve. */
    public IntentoExamen registrarIntento(int aciertos, int totalPreguntas) {
        IntentoExamen intento = new IntentoExamen(System.currentTimeMillis(), aciertos, totalPreguntas, false);
        listaIntentos.add(intento);
        return intento;
    }

    /** Agrega un intento ya existente (lo usa la persistencia). */
    public void restaurarIntento(IntentoExamen intento) {
        if (intento != null) {
            listaIntentos.add(intento);
        }
    }

    public List<IntentoExamen> getIntentos() {
        return Collections.unmodifiableList(listaIntentos);
    }

    /** Intentos que todavía no se suben a la nube (DM-86). */
    public List<IntentoExamen> getIntentosSinSincronizar() {
        List<IntentoExamen> pendientes = new ArrayList<>();
        for (IntentoExamen intento : listaIntentos) {
            if (!intento.isSincronizado()) {
                pendientes.add(intento);
            }
        }
        return pendientes;
    }

    /** {@code true} si no tiene fuentes ni material (no vale la pena guardarlo). */
    public boolean estaVacio() {
        return nombreDocumento == null && textoDocumento.trim().isEmpty() && listaContextos.isEmpty()
                && listaFlashcards.isEmpty() && listaPreguntas.isEmpty() && mapaMental == null && infografia == null
                && listaIntentos.isEmpty();
    }

    /** Texto donde busca el panel de cuadernos: título, fuentes y contenido. */
    public boolean contiene(String consulta) {
        if (consulta == null || consulta.trim().isEmpty()) {
            return true;
        }
        String buscado = consulta.trim().toLowerCase();
        if (titulo.toLowerCase().contains(buscado) || getResumenFuentes().toLowerCase().contains(buscado)
                || textoDocumento.toLowerCase().contains(buscado)) {
            return true;
        }
        for (Flashcard flashcard : listaFlashcards) {
            if (flashcard.getPregunta().toLowerCase().contains(buscado)
                    || flashcard.getRespuesta().toLowerCase().contains(buscado)) {
                return true;
            }
        }
        for (PreguntaExamen pregunta : listaPreguntas) {
            if (pregunta.getEnunciado().toLowerCase().contains(buscado)) {
                return true;
            }
        }
        return false;
    }

    @Override
    public String toString() {
        return "CuadernoEstudio{id='" + id + "', titulo='" + titulo + "', flashcards=" + listaFlashcards.size()
                + ", preguntas=" + listaPreguntas.size() + "}";
    }
}
