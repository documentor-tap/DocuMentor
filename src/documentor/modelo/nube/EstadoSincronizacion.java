package documentor.modelo.nube;

import documentor.modelo.ia.JsonSimple;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Lo que ya se subió a Supabase, guardado en {@code ~/.documentor/sincronizacion.json}:
 * fecha de la última versión subida de cada cuaderno, intentos de examen enviados,
 * eliminaciones pendientes y fecha de las preferencias subidas.
 *
 * <p>Se guarda aparte de los cuadernos para que la sincronización nunca escriba sobre el
 * archivo de un cuaderno que la interfaz está editando. Si cambia el servidor o el
 * dispositivo, el estado se reinicia y todo se vuelve a subir.</p>
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class EstadoSincronizacion {

    private final File archivo;
    private String origen = "";
    private final Map<String, Long> cuadernosSubidos = new LinkedHashMap<>();
    private final Set<String> intentosSubidos = new LinkedHashSet<>();
    private final Set<String> eliminacionesPendientes = new LinkedHashSet<>();
    private long preferenciasSubidas;
    private long ultimaSincronizacion;

    public EstadoSincronizacion(File archivo) {
        this.archivo = archivo;
    }

    public static EstadoSincronizacion enCarpetaPredeterminada() {
        return new EstadoSincronizacion(new File(new File(System.getProperty("user.home"), ".documentor"),
                "sincronizacion.json"));
    }

    /** Carga el estado; si es de otro servidor o dispositivo, empieza de cero. */
    @SuppressWarnings("unchecked")
    public synchronized void cargar(ConfiguracionNube configuracion) {
        String esperado = configuracion.getUrl() + "|" + configuracion.getIdDispositivo();
        limpiar();
        origen = esperado;
        if (!archivo.isFile()) {
            return;
        }
        try {
            Object json = JsonSimple.parsear(new String(Files.readAllBytes(archivo.toPath()), StandardCharsets.UTF_8));
            if (!(json instanceof Map)) {
                return;
            }
            Map<String, Object> raiz = (Map<String, Object>) json;
            Object pendientes = raiz.get("eliminacionesPendientes");
            if (pendientes instanceof List) {
                for (Object id : (List<Object>) pendientes) {
                    eliminacionesPendientes.add(String.valueOf(id));
                }
            }
            if (!esperado.equals(raiz.get("origen"))) {
                return;   // otro servidor o dispositivo: se vuelve a subir todo
            }
            Object cuadernos = raiz.get("cuadernos");
            if (cuadernos instanceof Map) {
                for (Map.Entry<String, Object> e : ((Map<String, Object>) cuadernos).entrySet()) {
                    if (e.getValue() instanceof Number) {
                        cuadernosSubidos.put(e.getKey(), ((Number) e.getValue()).longValue());
                    }
                }
            }
            Object intentos = raiz.get("intentos");
            if (intentos instanceof List) {
                for (Object clave : (List<Object>) intentos) {
                    intentosSubidos.add(String.valueOf(clave));
                }
            }
            Object prefs = raiz.get("preferencias");
            preferenciasSubidas = prefs instanceof Number ? ((Number) prefs).longValue() : 0L;
            Object ultima = raiz.get("ultimaSincronizacion");
            ultimaSincronizacion = ultima instanceof Number ? ((Number) ultima).longValue() : 0L;
        } catch (IOException | IllegalArgumentException e) {
            // estado dañado: se vuelve a subir todo (las operaciones son idempotentes)
        }
    }

    private void limpiar() {
        cuadernosSubidos.clear();
        intentosSubidos.clear();
        eliminacionesPendientes.clear();
        preferenciasSubidas = 0L;
        ultimaSincronizacion = 0L;
    }

    public synchronized void guardar() throws IOException {
        Map<String, Object> raiz = new LinkedHashMap<>();
        raiz.put("version", 1);
        raiz.put("origen", origen);
        raiz.put("cuadernos", new LinkedHashMap<String, Object>(cuadernosSubidos));
        raiz.put("intentos", new ArrayList<Object>(intentosSubidos));
        raiz.put("eliminacionesPendientes", new ArrayList<Object>(eliminacionesPendientes));
        raiz.put("preferencias", preferenciasSubidas);
        raiz.put("ultimaSincronizacion", ultimaSincronizacion);
        File carpeta = archivo.getAbsoluteFile().getParentFile();
        if (carpeta != null && !carpeta.isDirectory() && !carpeta.mkdirs()) {
            throw new IOException("No se pudo crear la carpeta " + carpeta);
        }
        Files.write(archivo.toPath(), JsonSimple.serializar(raiz, true).getBytes(StandardCharsets.UTF_8));
    }

    // ------------------------------------------------------------------ Consultas y marcas

    public synchronized boolean cuadernoAlDia(String id, long actualizadoEn) {
        Long subido = cuadernosSubidos.get(id);
        return subido != null && subido >= actualizadoEn;
    }

    public synchronized void marcarCuaderno(String id, long actualizadoEn) {
        cuadernosSubidos.put(id, actualizadoEn);
    }

    public static String claveIntento(String idCuaderno, long fecha) {
        return idCuaderno + "|" + fecha;
    }

    public synchronized boolean intentoSubido(String clave) {
        return intentosSubidos.contains(clave);
    }

    public synchronized void marcarIntento(String clave) {
        intentosSubidos.add(clave);
    }

    /** El cuaderno se borró localmente: hay que borrarlo también de la nube. */
    public synchronized void agregarEliminacion(String id) {
        eliminacionesPendientes.add(id);
        cuadernosSubidos.remove(id);
    }

    public synchronized List<String> getEliminacionesPendientes() {
        return new ArrayList<>(eliminacionesPendientes);
    }

    public synchronized void quitarEliminacion(String id) {
        eliminacionesPendientes.remove(id);
    }

    public synchronized boolean estaEliminado(String id) {
        return eliminacionesPendientes.contains(id);
    }

    public synchronized boolean preferenciasAlDia(long actualizadoEn) {
        return preferenciasSubidas >= actualizadoEn && preferenciasSubidas > 0;
    }

    public synchronized void marcarPreferencias(long actualizadoEn) {
        preferenciasSubidas = actualizadoEn;
    }

    public synchronized long getUltimaSincronizacion() {
        return ultimaSincronizacion;
    }

    public synchronized void marcarSincronizado(long fecha) {
        ultimaSincronizacion = fecha;
    }
}
