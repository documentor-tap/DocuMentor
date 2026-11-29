package documentor.modelo.nube;

import documentor.modelo.ia.ConfianzaCertificados;
import documentor.modelo.ia.JsonSimple;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLEncoder;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;

/**
 * Cliente mínimo de la API REST de Supabase (PostgREST) con {@link HttpURLConnection}, sin SDK
 * ni dependencias (Java 8). Cada petición manda el encabezado {@code x-device-id}, que las
 * políticas RLS de {@code docs/sprint5/supabase_esquema.sql} usan para que cada dispositivo
 * solo vea y modifique sus propias filas.
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class ClienteSupabase {

    private static final int TIEMPO_CONEXION_MS = 10_000;
    private static final int TIEMPO_LECTURA_MS = 25_000;

    private final ConfiguracionNube configuracion;

    public ClienteSupabase(ConfiguracionNube configuracion) {
        this.configuracion = configuracion;
    }

    /** Inserta o actualiza filas (clave en conflicto: {@code columnaConflicto}). */
    public void upsert(String tabla, List<? extends Map<String, Object>> filas, String columnaConflicto)
            throws ExcepcionNube {
        if (filas.isEmpty()) {
            return;
        }
        peticion("POST", tabla + "?on_conflict=" + codificar(columnaConflicto),
                JsonSimple.serializar(filas, false), "resolution=merge-duplicates,return=minimal");
    }

    public void insertar(String tabla, List<? extends Map<String, Object>> filas) throws ExcepcionNube {
        if (filas.isEmpty()) {
            return;
        }
        peticion("POST", tabla, JsonSimple.serializar(filas, false), "return=minimal");
    }

    /** @param filtro filtro PostgREST, p. ej. {@code id=eq.<uuid>&device_id=eq.<uuid>} */
    public void eliminar(String tabla, String filtro) throws ExcepcionNube {
        peticion("DELETE", tabla + "?" + filtro, null, "return=minimal");
    }

    /** @param consulta p. ej. {@code select=id,actualizado_en&device_id=eq.<uuid>} */
    public List<Object> seleccionar(String tabla, String consulta) throws ExcepcionNube {
        String respuesta = peticion("GET", tabla + "?" + consulta, null, null);
        try {
            Object json = JsonSimple.parsear(respuesta.trim().isEmpty() ? "[]" : respuesta);
            if (json instanceof List) {
                @SuppressWarnings("unchecked")
                List<Object> lista = (List<Object>) json;
                return lista;
            }
        } catch (IllegalArgumentException e) {
            throw new ExcepcionNube("Supabase devolvió una respuesta ilegible.", false, e);
        }
        return new ArrayList<>();
    }

    /** Codifica un valor para usarlo dentro de un filtro de la URL. */
    public static String codificar(String valor) {
        try {
            return URLEncoder.encode(valor, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    // ------------------------------------------------------------------ HTTP

    private String peticion(String metodo, String rutaYConsulta, String cuerpo, String preferencias)
            throws ExcepcionNube {
        if (!configuracion.estaConfigurada()) {
            throw new ExcepcionNube("Supabase no está configurado.", false);
        }
        HttpURLConnection conexion = null;
        try {
            conexion = (HttpURLConnection) new URL(configuracion.getUrl() + "/rest/v1/" + rutaYConsulta)
                    .openConnection();
            if (conexion instanceof HttpsURLConnection) {
                ((HttpsURLConnection) conexion).setSSLSocketFactory(ConfianzaCertificados.fabrica());
            }
            conexion.setRequestMethod(metodo);
            conexion.setConnectTimeout(TIEMPO_CONEXION_MS);
            conexion.setReadTimeout(TIEMPO_LECTURA_MS);
            conexion.setRequestProperty("apikey", configuracion.getClaveAnonima());
            conexion.setRequestProperty("Authorization", "Bearer " + configuracion.getClaveAnonima());
            conexion.setRequestProperty("x-device-id", configuracion.getIdDispositivo());
            conexion.setRequestProperty("Accept", "application/json");
            if (preferencias != null) {
                conexion.setRequestProperty("Prefer", preferencias);
            }
            if (cuerpo != null) {
                conexion.setDoOutput(true);
                conexion.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (OutputStream salida = conexion.getOutputStream()) {
                    salida.write(cuerpo.getBytes(StandardCharsets.UTF_8));
                }
            }
            int codigo = conexion.getResponseCode();
            String respuesta = leerTodo(codigo >= 400 ? conexion.getErrorStream() : conexion.getInputStream());
            if (codigo >= 400) {
                throw errorHttp(codigo, respuesta);
            }
            return respuesta;
        } catch (UnknownHostException | ConnectException | SocketTimeoutException e) {
            throw new ExcepcionNube("Sin conexión con Supabase (" + e.getClass().getSimpleName() + ").", true, e);
        } catch (SSLException e) {
            throw new ExcepcionNube("No se pudo verificar el certificado de Supabase: " + e.getMessage(), true, e);
        } catch (IOException e) {
            throw new ExcepcionNube("Error de red con Supabase: " + e.getMessage(), true, e);
        } finally {
            if (conexion != null) {
                conexion.disconnect();
            }
        }
    }

    private static ExcepcionNube errorHttp(int codigo, String cuerpo) {
        String detalle = cuerpo == null ? "" : cuerpo;
        try {
            Object json = JsonSimple.parsear(detalle);
            if (json instanceof Map && ((Map<?, ?>) json).get("message") != null) {
                detalle = String.valueOf(((Map<?, ?>) json).get("message"));
            }
        } catch (IllegalArgumentException e) {
            // cuerpo no JSON
        }
        if (detalle.length() > 240) {
            detalle = detalle.substring(0, 240) + "…";
        }
        switch (codigo) {
            case 401:
                return new ExcepcionNube("La clave anónima de Supabase no es válida (401).", false);
            case 403:
                return new ExcepcionNube("Supabase rechazó la operación por sus políticas RLS (403): " + detalle, false);
            case 404:
                return new ExcepcionNube("No existe la tabla en Supabase (404). Ejecuta "
                        + "docs/sprint5/supabase_esquema.sql en el SQL Editor. " + detalle, false);
            default:
                return new ExcepcionNube("Supabase respondió " + codigo + ": " + detalle, codigo >= 500);
        }
    }

    private static String leerTodo(InputStream entrada) throws IOException {
        if (entrada == null) {
            return "";
        }
        try (InputStream in = entrada) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] bufer = new byte[8192];
            int leidos;
            while ((leidos = in.read(bufer)) != -1) {
                bytes.write(bufer, 0, leidos);
            }
            return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
