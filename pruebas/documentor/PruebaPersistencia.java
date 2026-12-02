package documentor;

import documentor.modelo.*;
import documentor.modelo.ia.JsonSimple;
import documentor.modelo.persistencia.*;
import java.io.File;
import java.nio.file.Files;
import java.util.*;

/**
 * DM-84 / DM-85 · Modelo y persistencia local. Áreas asignadas: Uriel (UM) y Brian (BG). Escrita por Ángel Ismael.
 */
public final class PruebaPersistencia {
    private static Comprobador comprobador;
    static void ok(boolean condicion, String m) {
        comprobador.ok(condicion, m);
    }

    @SuppressWarnings("unchecked")
    public static int ejecutar() throws Exception {
        comprobador = new Comprobador("Persistencia local de cuadernos (DM-84 / DM-85)");
        // JsonSimple ida y vuelta
        Map<String,Object> m = new LinkedHashMap<>();
        m.put("t", "Ñandú \"comillas\" \\ \n tab\t ✓"); m.put("n", 3.0); m.put("e", 7); m.put("d", 2.5);
        m.put("l", Arrays.<Object>asList(true, null, "x")); m.put("v", new LinkedHashMap<>()); m.put("vl", new ArrayList<>());
        String s1 = JsonSimple.serializar(m, false), s2 = JsonSimple.serializar(m, true);
        ok(s1.contains("\"n\":3,") && s1.contains("\"d\":2.5"), "enteros sin .0: " + s1);
        ok(JsonSimple.parsear(s1).toString().equals(JsonSimple.parsear(s2).toString()), "legible y compacto equivalen");
        ok(((Map<?,?>) JsonSimple.parsear(s2)).get("t").equals(m.get("t")), "escapes y unicode");

        File dir = Files.createTempDirectory("cuadernos").toFile();
        File tmpDoc = new File(dir, "apuntes_prueba.txt");
        Files.write(tmpDoc.toPath(), "hola".getBytes("UTF-8"));
        AlmacenLocalJson almacen = new AlmacenLocalJson(new File(dir, "sub/cuadernos"));
        ok(almacen.listar().isEmpty(), "lista vacía sin carpeta");

        CuadernoEstudio c = CuadernoEstudio.crearNuevo("  Redes   Unidad 2 ");
        ok(c.getTitulo().equals("Redes Unidad 2"), "título normalizado");
        c.setDocumento(new Documento("apuntes.txt", "El modelo OSI tiene siete capas.", tmpDoc));
        c.agregarContexto(new ReferenciaContexto("guia.pdf", tmpDoc.getAbsolutePath(), tmpDoc.length(), tmpDoc.lastModified()));
        c.agregarContexto(new ReferenciaContexto(null, new File(dir, "no_existe.pdf").getPath(), 10, 0));
        c.reemplazarFlashcards(Arrays.asList(new Flashcard("¿Capas OSI?", "Siete"), new Flashcard("¿TCP?", "Transporte")));
        PreguntaExamen p1 = new PreguntaExamen("¿Capa 3?", Arrays.asList("Red","Física","Enlace","Sesión"), 0);
        PreguntaExamen p2 = new PreguntaExamen("¿Capa 1?", Arrays.asList("Red","Física","Enlace","Sesión"), 1);
        p1.responder(2);
        c.reemplazarPreguntas(Arrays.asList(p1, p2));
        c.setMapaMental((Map<String,Object>) JsonSimple.parsear("{\"titulo\":\"OSI\",\"ramas\":[{\"titulo\":\"Capas\",\"subramas\":[{\"titulo\":\"Red\",\"detalle\":\"Enruta\"}]}]}"));
        c.registrarIntento(7, 10);
        almacen.guardar(c);

        File arch = new File(almacen.getCarpeta(), c.getId() + ".json");
        ok(arch.isFile() && new File(almacen.getCarpeta(), "indice.json").isFile(), "se crean <id>.json e indice.json");
        ok(!new File(almacen.getCarpeta(), c.getId() + ".json.tmp").exists(), "no queda temporal");

        CuadernoEstudio r = almacen.cargar(c.getId());
        ok(r.getTitulo().equals(c.getTitulo()) && r.getCreadoEn() == c.getCreadoEn() && r.getActualizadoEn() == c.getActualizadoEn(), "título y fechas");
        ok(r.getDocumento().getContenido().equals("El modelo OSI tiene siete capas.") && r.getDocumento().getArchivoOrigen().equals(tmpDoc.getAbsoluteFile()), "documento");
        ok(r.getFlashcards().size() == 2 && r.getFlashcards().get(0).getPregunta().equals("¿Capas OSI?"), "flashcards");
        ok(r.getPreguntas().size() == 2 && r.getPreguntas().get(0).isConfirmada() && r.getPreguntas().get(0).getIndiceSeleccionado() == 2
           && !r.getPreguntas().get(1).isConfirmada(), "examen con respuesta restaurada");
        ok(JsonSimple.serializar(r.getMapaMental(), false).equals(JsonSimple.serializar(c.getMapaMental(), false)), "mapa mental");
        ok(r.getInfografia() == null, "infografía nula");
        ok(r.getIntentos().size() == 1 && r.getIntentos().get(0).getPorcentaje() == 70.0 && r.getIntentosSinSincronizar().size() == 1, "intentos");
        ok(r.getContextos().get(0).revisarEstado() == ReferenciaContexto.Estado.DISPONIBLE, "contexto disponible");
        ok(r.getContextos().get(1).revisarEstado() == ReferenciaContexto.Estado.NO_ENCONTRADO && r.getContextos().get(1).getNombre().equals("no_existe.pdf"), "contexto movido detectado");
        ok(r.getResumenFuentes().equals("apuntes.txt + 2 PDF"), "resumen fuentes: " + r.getResumenFuentes());

        Thread.sleep(5);
        CuadernoEstudio c2 = CuadernoEstudio.crearNuevo("Bases de datos");
        almacen.guardar(c2);
        List<ResumenCuaderno> lista = almacen.listar();
        ok(lista.size() == 2 && lista.get(0).getId().equals(c2.getId()), "índice ordenado por reciente");
        ok(lista.get(1).getTotalFlashcards() == 2 && lista.get(1).getTotalPreguntas() == 2, "conteos en índice");

        ok(almacen.buscar("datos").size() == 1, "buscar por título");
        ok(almacen.buscar("siete").size() == 1 && almacen.buscar("siete").get(0).getId().equals(c.getId()), "buscar por contenido");
        ok(almacen.buscar("zzz").isEmpty() && almacen.buscar(" ").size() == 2, "buscar sin resultados / vacío");

        almacen.renombrar(c.getId(), "Redes II");
        ok(almacen.listar().get(0).getTitulo().equals("Redes II"), "renombrar sube al inicio");

        Files.write(new File(almacen.getCarpeta(), "indice.json").toPath(), "{roto".getBytes("UTF-8"));
        ok(almacen.listar().size() == 2, "índice dañado se reconstruye");
        new File(almacen.getCarpeta(), "indice.json").delete();
        ok(almacen.listar().size() == 2 && new File(almacen.getCarpeta(), "indice.json").isFile(), "índice faltante se reconstruye");

        Files.write(new File(almacen.getCarpeta(), "danado-1.json").toPath(), "no es json".getBytes("UTF-8"));
        ok(almacen.reconstruirIndice().size() == 2 && new File(almacen.getCarpeta(), "danado-1.json").exists(), "cuaderno dañado se omite y no se borra");
        try { almacen.cargar("danado-1"); ok(false, "cargar dañado debe fallar"); } catch (java.io.IOException e) { ok(true, "cargar dañado -> IOException: " + e.getMessage()); }

        try { almacen.cargar("../../etc/passwd"); ok(false, "id con ruta"); } catch (IllegalArgumentException e) { ok(true, "id con ruta rechazado"); }

        almacen.eliminar(c2.getId());
        ok(almacen.listar().size() == 1 && !new File(almacen.getCarpeta(), c2.getId() + ".json").exists(), "eliminar");
        almacen.eliminar(c2.getId());
        ok(true, "eliminar dos veces no falla");

        String json = new String(Files.readAllBytes(arch.toPath()), "UTF-8")
            .replace("\"respuesta\": \"Siete\"", "\"respuesta\": \"  \"").replace("\"correcta\": 1", "\"correcta\": 9");
        CuadernoEstudio t = ConvertidorCuaderno.desdeMapa(JsonSimple.parsear(json));
        ok(t.getFlashcards().size() == 1 && t.getPreguntas().size() == 1, "elementos dañados se omiten");
        try { ConvertidorCuaderno.desdeMapa(JsonSimple.parsear(json.replace("\"version\": 1", "\"version\": 99"))); ok(false, "versión futura"); }
        catch (IllegalArgumentException e) { ok(true, "versión futura rechazada"); }

        return comprobador.terminar();
    }
}
