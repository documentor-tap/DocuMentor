package documentor.modelo.nube;

import documentor.modelo.CuadernoEstudio;
import documentor.modelo.IntentoExamen;
import documentor.modelo.PreferenciasUsuario;
import documentor.modelo.persistencia.AlmacenLocalJson;
import documentor.modelo.persistencia.ConvertidorCuaderno;
import documentor.modelo.persistencia.ResumenCuaderno;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Sincronización silenciosa con Supabase (Sprint 5 · DM-86). El Controlador la ejecuta en un
 * {@code SwingWorker}; nunca toca Swing. Sube:
 * <ul>
 *   <li>los cuadernos que cambiaron desde la última vez ({@code cuadernos_respaldo}),</li>
 *   <li>los intentos de examen nuevos ({@code historial_examenes}),</li>
 *   <li>las preferencias visuales ({@code preferencias_usuario}),</li>
 *   <li>y borra de la nube los cuadernos eliminados localmente.</li>
 * </ul>
 * Además descarga los cuadernos de este dispositivo que no existan localmente (p. ej. tras
 * reinstalar la app conservando {@code usuario.device.id}). Sin credenciales o sin Internet
 * no lanza errores: devuelve un {@link Resultado} con el estado para la barra de estado.
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class SincronizadorNube {

    /** Estado que muestra la barra de estado. */
    public enum Estado { DESACTIVADA, SINCRONIZANDO, AL_DIA, SIN_CONEXION, ERROR }

    /** Resultado de una sincronización. */
    public static final class Resultado {
        public final Estado estado;
        public final String mensaje;
        public final int cuadernosSubidos;
        public final int intentosSubidos;
        public final int eliminados;
        public final int restaurados;
        public final long fecha;

        Resultado(Estado estado, String mensaje, int cuadernosSubidos, int intentosSubidos, int eliminados,
                  int restaurados) {
            this.estado = estado;
            this.mensaje = mensaje;
            this.cuadernosSubidos = cuadernosSubidos;
            this.intentosSubidos = intentosSubidos;
            this.eliminados = eliminados;
            this.restaurados = restaurados;
            this.fecha = System.currentTimeMillis();
        }
    }

    public static final String TABLA_CUADERNOS = "cuadernos_respaldo";
    public static final String TABLA_HISTORIAL = "historial_examenes";
    public static final String TABLA_PREFERENCIAS = "preferencias_usuario";
    /** Máximo de caracteres del texto del documento que se respaldan en la nube. */
    public static final int MAXIMO_TEXTO_NUBE = 50_000;
    private static final int TAMANO_LOTE = 10;
    private static final int MAXIMO_RESTAURAR = 20;

    private final ConfiguracionNube configuracion;
    private final ClienteSupabase cliente;
    private final EstadoSincronizacion estado;

    public SincronizadorNube(ConfiguracionNube configuracion, ClienteSupabase cliente, EstadoSincronizacion estado) {
        this.configuracion = configuracion;
        this.cliente = cliente;
        this.estado = estado;
        estado.cargar(configuracion);
    }

    public static SincronizadorNube crear(ConfiguracionNube configuracion) {
        return new SincronizadorNube(configuracion, new ClienteSupabase(configuracion),
                EstadoSincronizacion.enCarpetaPredeterminada());
    }

    public boolean estaActiva() {
        return configuracion.estaConfigurada();
    }

    public ConfiguracionNube getConfiguracion() {
        return configuracion;
    }

    public long getUltimaSincronizacion() {
        return estado.getUltimaSincronizacion();
    }

    /** Anota que el cuaderno se borró localmente; se borrará de la nube en la próxima sincronización. */
    public void registrarEliminacion(String idCuaderno) {
        estado.agregarEliminacion(idCuaderno);
        try {
            estado.guardar();
        } catch (IOException e) {
            // se reintenta al guardar el estado en la siguiente sincronización
        }
    }

    // ------------------------------------------------------------------ Sincronización completa

    /** Sincroniza todo. Puede tardar: llamar solo desde un hilo de fondo. */
    public synchronized Resultado sincronizar(AlmacenLocalJson almacen, PreferenciasUsuario preferencias) {
        if (!configuracion.estaConfigurada()) {
            return new Resultado(Estado.DESACTIVADA, "Sin credenciales de Supabase: modo 100 % local.", 0, 0, 0, 0);
        }
        int eliminados = 0;
        int subidos = 0;
        int intentos = 0;
        int restaurados = 0;
        try {
            eliminados = subirEliminaciones();
            List<ResumenCuaderno> locales = almacen.listar();
            List<CuadernoEstudio> cambiados = new ArrayList<>();
            for (ResumenCuaderno resumen : locales) {
                if (!estado.cuadernoAlDia(resumen.getId(), resumen.getActualizadoEn())) {
                    try {
                        cambiados.add(almacen.cargar(resumen.getId()));
                    } catch (IOException dañado) {
                        // cuaderno dañado: no se sube
                    }
                }
            }
            subidos = subirCuadernos(cambiados);
            intentos = subirIntentos(cambiados);
            subirPreferencias(preferencias);
            restaurados = restaurarFaltantes(almacen, locales);
            estado.marcarSincronizado(System.currentTimeMillis());
            estado.guardar();
            return new Resultado(Estado.AL_DIA, resumen(subidos, intentos, eliminados, restaurados),
                    subidos, intentos, eliminados, restaurados);
        } catch (ExcepcionNube e) {
            guardarEstadoSinFallar();
            return new Resultado(e.isSinConexion() ? Estado.SIN_CONEXION : Estado.ERROR, e.getMessage(),
                    subidos, intentos, eliminados, restaurados);
        } catch (IOException e) {
            guardarEstadoSinFallar();
            return new Resultado(Estado.ERROR, "Error local al sincronizar: " + e.getMessage(),
                    subidos, intentos, eliminados, restaurados);
        }
    }

    private void guardarEstadoSinFallar() {
        try {
            estado.guardar();
        } catch (IOException ignorado) {
            // se reintenta en la siguiente sincronización
        }
    }

    private static String resumen(int subidos, int intentos, int eliminados, int restaurados) {
        if (subidos + intentos + eliminados + restaurados == 0) {
            return "Todo al día.";
        }
        List<String> partes = new ArrayList<>();
        if (subidos > 0) {
            partes.add(subidos + (subidos == 1 ? " cuaderno subido" : " cuadernos subidos"));
        }
        if (intentos > 0) {
            partes.add(intentos + (intentos == 1 ? " intento" : " intentos") + " de examen");
        }
        if (eliminados > 0) {
            partes.add(eliminados + (eliminados == 1 ? " eliminado" : " eliminados"));
        }
        if (restaurados > 0) {
            partes.add(restaurados + (restaurados == 1 ? " restaurado" : " restaurados") + " desde la nube");
        }
        return String.join(", ", partes) + ".";
    }

    // ------------------------------------------------------------------ Pasos

    private int subirEliminaciones() throws ExcepcionNube {
        int total = 0;
        for (String id : estado.getEliminacionesPendientes()) {
            cliente.eliminar(TABLA_CUADERNOS, "id=eq." + ClienteSupabase.codificar(id)
                    + "&device_id=eq." + ClienteSupabase.codificar(configuracion.getIdDispositivo()));
            estado.quitarEliminacion(id);
            total++;
        }
        return total;
    }

    private int subirCuadernos(List<CuadernoEstudio> cuadernos) throws ExcepcionNube {
        int total = 0;
        for (int inicio = 0; inicio < cuadernos.size(); inicio += TAMANO_LOTE) {
            List<CuadernoEstudio> lote = cuadernos.subList(inicio, Math.min(cuadernos.size(), inicio + TAMANO_LOTE));
            List<Map<String, Object>> filas = new ArrayList<>();
            for (CuadernoEstudio cuaderno : lote) {
                filas.add(filaCuaderno(cuaderno));
            }
            cliente.upsert(TABLA_CUADERNOS, filas, "id");
            for (CuadernoEstudio cuaderno : lote) {
                estado.marcarCuaderno(cuaderno.getId(), cuaderno.getActualizadoEn());
                total++;
            }
        }
        return total;
    }

    /** Fila de {@code cuadernos_respaldo}; el texto del documento se recorta para no saturar la nube. */
    Map<String, Object> filaCuaderno(CuadernoEstudio cuaderno) {
        Map<String, Object> contenido = ConvertidorCuaderno.aMapa(cuaderno);
        Object documento = contenido.get("documento");
        if (documento instanceof Map) {
            @SuppressWarnings("unchecked")
            Map<String, Object> doc = (Map<String, Object>) documento;
            Object texto = doc.get("texto");
            if (texto instanceof String && ((String) texto).length() > MAXIMO_TEXTO_NUBE) {
                doc.put("texto", ((String) texto).substring(0, MAXIMO_TEXTO_NUBE));
                doc.put("textoRecortado", Boolean.TRUE);
            }
        }
        Map<String, Object> fila = new LinkedHashMap<>();
        fila.put("id", cuaderno.getId());
        fila.put("device_id", configuracion.getIdDispositivo());
        fila.put("titulo", cuaderno.getTitulo());
        fila.put("resumen_fuentes", cuaderno.getResumenFuentes());
        fila.put("contenido_json", contenido);
        fila.put("actualizado_en", Instant.ofEpochMilli(cuaderno.getActualizadoEn()).toString());
        return fila;
    }

    private int subirIntentos(List<CuadernoEstudio> cuadernos) throws ExcepcionNube {
        List<Map<String, Object>> filas = new ArrayList<>();
        List<String> claves = new ArrayList<>();
        for (CuadernoEstudio cuaderno : cuadernos) {
            for (IntentoExamen intento : cuaderno.getIntentos()) {
                String clave = EstadoSincronizacion.claveIntento(cuaderno.getId(), intento.getFecha());
                if (estado.intentoSubido(clave)) {
                    continue;
                }
                Map<String, Object> fila = new LinkedHashMap<>();
                fila.put("device_id", configuracion.getIdDispositivo());
                fila.put("cuaderno_id", cuaderno.getId());
                fila.put("titulo_cuaderno", cuaderno.getTitulo());
                fila.put("aciertos", intento.getAciertos());
                fila.put("total_preguntas", intento.getTotalPreguntas());
                fila.put("porcentaje", intento.getPorcentaje());
                fila.put("fecha_intento", Instant.ofEpochMilli(intento.getFecha()).toString());
                filas.add(fila);
                claves.add(clave);
            }
        }
        cliente.insertar(TABLA_HISTORIAL, filas);
        for (String clave : claves) {
            estado.marcarIntento(clave);
        }
        return filas.size();
    }

    private void subirPreferencias(PreferenciasUsuario preferencias) throws ExcepcionNube {
        if (preferencias == null || preferencias.getActualizadoEn() <= 0
                || estado.preferenciasAlDia(preferencias.getActualizadoEn())) {
            return;
        }
        Map<String, Object> fila = new LinkedHashMap<>();
        fila.put("device_id", configuracion.getIdDispositivo());
        fila.put("tema", preferencias.getTema());
        fila.put("escala_fuente", preferencias.getEscalaFuente());
        fila.put("densidad", preferencias.getDensidad());
        fila.put("modelo_preferido", preferencias.getModeloPreferido());
        fila.put("actualizado_en", Instant.ofEpochMilli(preferencias.getActualizadoEn()).toString());
        List<Map<String, Object>> filas = new ArrayList<>();
        filas.add(fila);
        cliente.upsert(TABLA_PREFERENCIAS, filas, "device_id");
        estado.marcarPreferencias(preferencias.getActualizadoEn());
    }

    /** Descarga los cuadernos de este dispositivo que no existen localmente. */
    private int restaurarFaltantes(AlmacenLocalJson almacen, List<ResumenCuaderno> locales)
            throws ExcepcionNube, IOException {
        Set<String> idsLocales = new HashSet<>();
        for (ResumenCuaderno resumen : locales) {
            idsLocales.add(resumen.getId());
        }
        String dispositivo = ClienteSupabase.codificar(configuracion.getIdDispositivo());
        int total = 0;
        for (Object fila : cliente.seleccionar(TABLA_CUADERNOS, "select=id&device_id=eq." + dispositivo)) {
            Object id = fila instanceof Map ? ((Map<?, ?>) fila).get("id") : null;
            if (!(id instanceof String) || idsLocales.contains(id) || estado.estaEliminado((String) id)
                    || !CuadernoEstudio.esIdValido((String) id) || total >= MAXIMO_RESTAURAR) {
                continue;
            }
            List<Object> contenido = cliente.seleccionar(TABLA_CUADERNOS, "select=contenido_json&id=eq."
                    + ClienteSupabase.codificar((String) id) + "&device_id=eq." + dispositivo);
            if (contenido.isEmpty() || !(contenido.get(0) instanceof Map)) {
                continue;
            }
            try {
                CuadernoEstudio cuaderno = ConvertidorCuaderno.desdeMapa(((Map<?, ?>) contenido.get(0)).get("contenido_json"));
                if (!cuaderno.getId().equals(id)) {
                    continue;
                }
                almacen.guardar(cuaderno);
                estado.marcarCuaderno(cuaderno.getId(), cuaderno.getActualizadoEn());
                total++;
            } catch (IllegalArgumentException dañado) {
                // respaldo dañado: se ignora
            }
        }
        return total;
    }
}
