package documentor.modelo.nube;

import documentor.modelo.ia.ConfiguracionIA;
import java.util.UUID;

/**
 * Configuración de Supabase (Sprint 5 · DM-86). Se lee de {@code documentor.properties}:
 * <pre>
 * supabase.url=https://xxxx.supabase.co
 * supabase.anon.key=eyJ...
 * usuario.device.id=  (se genera solo la primera vez)
 * </pre>
 * Si faltan la URL o la clave se usan las variables de entorno {@code SUPABASE_URL} y
 * {@code SUPABASE_ANON_KEY}; si tampoco existen, la app funciona 100 % local.
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class ConfiguracionNube {

    public static final String PROPIEDAD_URL = "supabase.url";
    public static final String PROPIEDAD_CLAVE = "supabase.anon.key";
    public static final String PROPIEDAD_DISPOSITIVO = "usuario.device.id";

    private final String url;
    private final String claveAnonima;
    private final String idDispositivo;
    private final boolean idGenerado;

    public ConfiguracionNube(String url, String claveAnonima, String idDispositivo) {
        String limpia = url == null ? "" : url.trim();
        while (limpia.endsWith("/")) {
            limpia = limpia.substring(0, limpia.length() - 1);
        }
        this.url = limpia;
        this.claveAnonima = claveAnonima == null ? "" : claveAnonima.trim();
        boolean valido = esIdValido(idDispositivo);
        this.idDispositivo = valido ? idDispositivo.trim() : UUID.randomUUID().toString();
        this.idGenerado = !valido;
    }

    /** Lee las tres claves (o las variables de entorno) de la configuración ya cargada. */
    public static ConfiguracionNube desde(ConfiguracionIA configuracion) {
        String url = configuracion.getPropiedad(PROPIEDAD_URL, System.getenv("SUPABASE_URL"));
        String clave = configuracion.getPropiedad(PROPIEDAD_CLAVE, System.getenv("SUPABASE_ANON_KEY"));
        return new ConfiguracionNube(url, clave, configuracion.getPropiedad(PROPIEDAD_DISPOSITIVO, null));
    }

    /** UUID (u otro identificador de letras, números y guiones de 8 a 64 caracteres). */
    public static boolean esIdValido(String id) {
        return id != null && id.trim().matches("[A-Za-z0-9-]{8,64}");
    }

    /**
     * Solo se sincroniza con una URL https y una clave anónima. Se admite {@code http://localhost}
     * únicamente para pruebas con un servidor local (Supabase CLI o un simulador).
     */
    public boolean estaConfigurada() {
        boolean urlValida = url.startsWith("https://") || url.matches("http://(localhost|127\\.0\\.0\\.1)(:\\d+)?");
        return urlValida && !claveAnonima.isEmpty();
    }

    public String getUrl() {
        return url;
    }

    public String getClaveAnonima() {
        return claveAnonima;
    }

    public String getIdDispositivo() {
        return idDispositivo;
    }

    /** {@code true} si el id se acaba de generar y todavía hay que guardarlo en el archivo. */
    public boolean isIdGenerado() {
        return idGenerado;
    }

    /** Servidor sin el protocolo, para mostrarlo en la barra de estado. */
    public String getServidor() {
        return url.replaceFirst("^https?://", "");
    }
}
