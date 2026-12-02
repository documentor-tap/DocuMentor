package documentor;

import com.sun.net.httpserver.HttpServer;
import documentor.modelo.*;
import documentor.modelo.ia.JsonSimple;
import documentor.modelo.nube.*;
import documentor.modelo.persistencia.*;
import java.io.*;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;

/**
 * DM-86 · Sincronización híbrida contra un PostgREST simulado en localhost (sin Internet).
 * Área asignada: Ángel Ismael (AR).
 */
public final class PruebaNube {
    private static Comprobador comprobador;
    static void ok(boolean condicion, String m) {
        comprobador.ok(condicion, m);
    }

    static final Map<String, Map<String, Map<String, Object>>> tablas = new HashMap<>();
    static final List<String> registro = new ArrayList<>();
    static volatile boolean caido = false;

    @SuppressWarnings("unchecked")
    public static int ejecutar() throws Exception {
        comprobador = new Comprobador("Sincronización con Supabase simulado (DM-86)");
        HttpServer srv = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        srv.createContext("/rest/v1/", ex -> {
            String tabla = ex.getRequestURI().getPath().substring("/rest/v1/".length());
            String q = ex.getRequestURI().getRawQuery() == null ? "" : URLDecoder.decode(ex.getRequestURI().getRawQuery(), "UTF-8");
            String dev = ex.getRequestHeaders().getFirst("x-device-id");
            boolean auth = "clave-anon".equals(ex.getRequestHeaders().getFirst("apikey"))
                    && "Bearer clave-anon".equals(ex.getRequestHeaders().getFirst("Authorization"));
            registro.add(ex.getRequestMethod() + " " + tabla + "?" + q + " prefer=" + ex.getRequestHeaders().getFirst("Prefer"));
            byte[] resp = new byte[0];
            int code = 200;
            if (caido) { code = 503; resp = "{\"message\":\"caido\"}".getBytes(); }
            else if (!auth) { code = 401; }
            else {
                Map<String, Map<String, Object>> t = tablas.computeIfAbsent(tabla, k -> new LinkedHashMap<>());
                String metodo = ex.getRequestMethod();
                if (metodo.equals("POST")) {
                    String cuerpo = new String(readAll(ex.getRequestBody()), StandardCharsets.UTF_8);
                    for (Object f : (List<Object>) JsonSimple.parsear(cuerpo)) {
                        Map<String, Object> fila = (Map<String, Object>) f;
                        if (!dev.equals(fila.get("device_id"))) { code = 403; break; }   // simula RLS por encabezado
                        String clave = q.contains("on_conflict=device_id") ? (String) fila.get("device_id")
                                : fila.containsKey("id") ? (String) fila.get("id") : UUID.randomUUID().toString();
                        t.put(clave, fila);
                    }
                    if (code == 200) code = 201;
                } else if (metodo.equals("DELETE")) {
                    String id = q.replaceAll(".*(^|&)id=eq\\.([^&]+).*", "$2");
                    Map<String, Object> f = t.get(id);
                    if (f != null && dev.equals(f.get("device_id"))) t.remove(id);
                    code = 204;
                } else if (metodo.equals("GET")) {
                    List<Object> out = new ArrayList<>();
                    String soloId = q.matches(".*(^|&)id=eq\\.([^&]+).*") ? q.replaceAll(".*(^|&)id=eq\\.([^&]+).*", "$2") : null;
                    for (Map.Entry<String, Map<String, Object>> e : t.entrySet()) {
                        if (!dev.equals(e.getValue().get("device_id"))) continue;
                        if (soloId != null && !soloId.equals(e.getKey())) continue;
                        Map<String, Object> r = new LinkedHashMap<>();
                        for (String col : q.replaceAll(".*select=([^&]+).*", "$1").split(",")) r.put(col, e.getValue().get(col));
                        out.add(r);
                    }
                    resp = JsonSimple.serializar(out, false).getBytes(StandardCharsets.UTF_8);
                }
            }
            ex.sendResponseHeaders(code, resp.length == 0 ? -1 : resp.length);
            if (resp.length > 0) ex.getResponseBody().write(resp);
            ex.close();
        });
        srv.start();
        String url = "http://127.0.0.1:" + srv.getAddress().getPort();

        File dir = Files.createTempDirectory("nube").toFile();
        AlmacenLocalJson almacen = new AlmacenLocalJson(new File(dir, "cuadernos"));
        ConfiguracionNube sinCred = new ConfiguracionNube("", "", null);
        ok(!sinCred.estaConfigurada() && sinCred.isIdGenerado() && ConfiguracionNube.esIdValido(sinCred.getIdDispositivo()), "sin credenciales: desactivada, id generado");
        SincronizadorNube.Resultado r0 = new SincronizadorNube(sinCred, new ClienteSupabase(sinCred),
                new EstadoSincronizacion(new File(dir, "s0.json"))).sincronizar(almacen, null);
        ok(r0.estado == SincronizadorNube.Estado.DESACTIVADA && registro.isEmpty(), "desactivada no hace peticiones");

        ConfiguracionNube cfg = new ConfiguracionNube(url + "/", "clave-anon", "11111111-2222-3333-4444-555555555555");
        EstadoSincronizacion estado = new EstadoSincronizacion(new File(dir, "sincronizacion.json"));
        SincronizadorNube sync = new SincronizadorNube(cfg, new ClienteSupabase(cfg), estado);

        CuadernoEstudio c1 = CuadernoEstudio.crearNuevo("Redes");
        StringBuilder largo = new StringBuilder(); for (int i = 0; i < 7000; i++) largo.append("palabra ");
        c1.restaurarDocumento("redes.txt", null, largo.toString());
        c1.reemplazarFlashcards(Arrays.asList(new Flashcard("¿Qué es TCP?", "Un protocolo")));
        c1.registrarIntento(3, 4);
        almacen.guardar(c1);
        CuadernoEstudio c2 = CuadernoEstudio.crearNuevo("Bases de datos");
        c2.reemplazarFlashcards(Arrays.asList(new Flashcard("¿SQL?", "Lenguaje")));
        almacen.guardar(c2);
        PreferenciasUsuario prefs = new PreferenciasUsuario();
        prefs.setTema("claro"); prefs.setEscalaFuente(1.2); prefs.marcarActualizado();

        SincronizadorNube.Resultado r1 = sync.sincronizar(almacen, prefs);
        System.out.println("         " + r1.mensaje);
        ok(r1.estado == SincronizadorNube.Estado.AL_DIA && r1.cuadernosSubidos == 2 && r1.intentosSubidos == 1, "primera sincronización sube 2 cuadernos y 1 intento");
        Map<String, Object> fila = tablas.get("cuadernos_respaldo").get(c1.getId());
        Map<String, Object> doc = (Map<String, Object>) ((Map<String, Object>) fila.get("contenido_json")).get("documento");
        ok(((String) doc.get("texto")).length() == SincronizadorNube.MAXIMO_TEXTO_NUBE && Boolean.TRUE.equals(doc.get("textoRecortado")), "texto largo recortado en la nube");
        ok("Redes".equals(fila.get("titulo")) && "redes.txt".equals(fila.get("resumen_fuentes")), "fila de cuaderno");
        Map<String, Object> intento = tablas.get("historial_examenes").values().iterator().next();
        ok(((Number) intento.get("porcentaje")).doubleValue() == 75.0 && c1.getId().equals(intento.get("cuaderno_id")), "fila de historial");
        Map<String, Object> pref = tablas.get("preferencias_usuario").get(cfg.getIdDispositivo());
        ok(pref != null && "claro".equals(pref.get("tema")) && ((Number) pref.get("escala_fuente")).doubleValue() == 1.2, "preferencias subidas");
        ok(registro.stream().anyMatch(l -> l.startsWith("POST cuadernos_respaldo?on_conflict=id prefer=resolution=merge-duplicates")), "upsert con merge-duplicates");

        registro.clear();
        SincronizadorNube.Resultado r2 = sync.sincronizar(almacen, prefs);
        ok(r2.estado == SincronizadorNube.Estado.AL_DIA && r2.cuadernosSubidos == 0 && r2.intentosSubidos == 0
                && registro.stream().noneMatch(l -> l.startsWith("POST")), "segunda vez no reenvía nada: " + r2.mensaje);

        CuadernoEstudio c1b = almacen.cargar(c1.getId()); c1b.registrarIntento(4, 4); almacen.guardar(c1b);
        SincronizadorNube.Resultado r3 = sync.sincronizar(almacen, prefs);
        ok(r3.cuadernosSubidos == 1 && r3.intentosSubidos == 1 && tablas.get("historial_examenes").size() == 2, "solo sube lo nuevo");

        almacen.eliminar(c2.getId()); sync.registrarEliminacion(c2.getId());
        caido = true;
        SincronizadorNube.Resultado r4 = sync.sincronizar(almacen, prefs);
        ok(r4.estado == SincronizadorNube.Estado.ERROR || r4.estado == SincronizadorNube.Estado.SIN_CONEXION, "servidor caído no lanza excepción: " + r4.estado);
        caido = false;
        SincronizadorNube.Resultado r5 = sync.sincronizar(almacen, prefs);
        ok(r5.eliminados == 1 && !tablas.get("cuadernos_respaldo").containsKey(c2.getId()), "eliminación pendiente se aplica al volver la conexión");

        // reinstalación: carpeta local vacía, mismo device_id
        AlmacenLocalJson nuevo = new AlmacenLocalJson(new File(dir, "otra"));
        SincronizadorNube sync2 = new SincronizadorNube(cfg, new ClienteSupabase(cfg), new EstadoSincronizacion(new File(dir, "otra.json")));
        SincronizadorNube.Resultado r6 = sync2.sincronizar(nuevo, null);
        ok(r6.restaurados == 1 && nuevo.listar().size() == 1 && nuevo.listar().get(0).getTitulo().equals("Redes"), "restaura cuadernos del dispositivo: " + r6.mensaje);

        // otro dispositivo no ve los datos
        ConfiguracionNube otro = new ConfiguracionNube(url, "clave-anon", "99999999-0000-0000-0000-000000000000");
        AlmacenLocalJson vacio = new AlmacenLocalJson(new File(dir, "vacio"));
        SincronizadorNube.Resultado r7 = new SincronizadorNube(otro, new ClienteSupabase(otro), new EstadoSincronizacion(new File(dir, "v.json"))).sincronizar(vacio, null);
        ok(r7.restaurados == 0 && vacio.listar().isEmpty(), "otro device_id no ve cuadernos ajenos");

        ConfiguracionNube malaClave = new ConfiguracionNube(url, "otra", "11111111-2222-3333-4444-555555555555");
        SincronizadorNube.Resultado r8 = new SincronizadorNube(malaClave, new ClienteSupabase(malaClave), new EstadoSincronizacion(new File(dir, "m.json"))).sincronizar(almacen, null);
        ok(r8.estado == SincronizadorNube.Estado.ERROR && r8.mensaje.contains("401"), "clave inválida: " + r8.mensaje);

        ConfiguracionNube sinRed = new ConfiguracionNube("http://127.0.0.1:1", "clave-anon", "11111111-2222-3333-4444-555555555555");
        SincronizadorNube.Resultado r9 = new SincronizadorNube(sinRed, new ClienteSupabase(sinRed), new EstadoSincronizacion(new File(dir, "n.json"))).sincronizar(almacen, null);
        ok(r9.estado == SincronizadorNube.Estado.SIN_CONEXION, "sin conexión: " + r9.mensaje);

        ok(new ConfiguracionNube("http://ejemplo.com", "k", null).estaConfigurada() == false, "http remoto rechazado");
        srv.stop(0);
        return comprobador.terminar();
    }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
        while ((n = in.read(buf)) != -1) b.write(buf, 0, n);
        return b.toByteArray();
    }
}
