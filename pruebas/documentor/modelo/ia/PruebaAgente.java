package documentor.modelo.ia;

import documentor.modelo.*;
import documentor.Comprobador;
import java.util.*;

/**
 * DM-92 / DM-93 · Contratos JSON, simulador sin conexión, enrutador y respaldo del agente.
 * Está en el paquete de ia para usar el constructor de GeneradorOpenRouter con un cliente falso.
 * Áreas asignadas: Uriel (UM) y Ángel Ismael (AR). Escrita por Ángel Ismael.
 */
public final class PruebaAgente {
    private static Comprobador comprobador;
    static void ok(boolean condicion, String m) {
        comprobador.ok(condicion, m);
    }

    static final String TEXTO = "Redes de computadoras\n\n"
            + "El modelo OSI se compone de:\n1. Capa física\n2. Capa de enlace\n3. Capa de red\n4. Capa de transporte\n\n"
            + "El protocolo TCP es un protocolo orientado a conexión que garantiza la entrega ordenada de datos. "
            + "El protocolo UDP es un protocolo sin conexión que prioriza la velocidad sobre la fiabilidad. "
            + "Internet creció un 85% entre 2010 y 2020 según el informe anual. "
            + "La latencia aumenta porque los paquetes atraviesan muchos enrutadores intermedios. "
            + "Una dirección IPv4 tiene 32 bits divididos en cuatro octetos.";

    public static int ejecutar() throws Exception {
        comprobador = new Comprobador("Agente, enrutador y contratos JSON (DM-92 / DM-93)");
        // ---------- Contratos
        Object jsonMapa = JsonSimple.parsear("{\"titulo\":\"Concepto Central\",\"ramas\":[{\"titulo\":\"Rama 1\",\"subramas\":[{\"titulo\":\"Subtema A\",\"detalle\":\"Explicación\"},{\"titulo\":\"\"}]},{\"titulo\":\"\",\"subramas\":[]},{\"titulo\":\"Rama 2\",\"subramas\":[\"texto suelto\"]}]}");
        MapaMental m = MapaMental.desdeJson(jsonMapa);
        ok(m.getTitulo().equals("Concepto Central") && m.getRamas().size() == 2 && m.getRamas().get(0).getSubramas().size() == 1
                && m.getRamas().get(1).getSubramas().get(0).getTitulo().equals("texto suelto"), "mapa: lee contrato y descarta incompletos");
        ok(JsonSimple.serializar(MapaMental.desdeJson(m.aJson()).aJson(), false).equals(JsonSimple.serializar(m.aJson(), false)), "mapa: ida y vuelta");
        ok(lanza(() -> MapaMental.desdeJson(JsonSimple.parsear("{\"titulo\":\"X\",\"ramas\":[]}"))), "mapa sin ramas -> error");
        ok(lanza(() -> MapaMental.desdeJson(JsonSimple.parsear("{\"ramas\":[{\"titulo\":\"a\"}]}"))), "mapa sin título -> error");

        Object jsonInfo = JsonSimple.parsear("{\"titulo\":\"Título\",\"subtitulo\":\"Síntesis\",\"datosClave\":[{\"valor\":\"85%\",\"etiqueta\":\"Dato\"},{\"valor\":1998,\"etiqueta\":\"Año\"},{\"valor\":\"\",\"etiqueta\":\"x\"}],\"secciones\":[{\"titulo\":\"Bloque 1\",\"puntos\":[\"Idea 1\",\"Idea 2\"]},{\"titulo\":\"Vacío\",\"puntos\":[]}],\"conclusion\":\"Resumen.\"}");
        Infografia inf = Infografia.desdeJson(jsonInfo);
        ok(inf.getDatosClave().size() == 2 && inf.getDatosClave().get(1).getValor().equals("1998") && inf.getSecciones().size() == 1
                && inf.getConclusion().equals("Resumen."), "infografía: lee contrato (número 1998 sin .0, omite vacíos)");
        ok(JsonSimple.serializar(Infografia.desdeJson(inf.aJson()).aJson(), false).equals(JsonSimple.serializar(inf.aJson(), false)), "infografía: ida y vuelta");
        ok(lanza(() -> Infografia.desdeJson(JsonSimple.parsear("{\"titulo\":\"X\",\"secciones\":[]}"))), "infografía sin secciones -> error");

        // ---------- Simulador sin conexión
        SimuladorIA sim = new SimuladorIA(new Random(1));
        MapaMental ms = sim.generarMapaMental(TEXTO, Collections.<ArchivoContexto>emptyList());
        System.out.println("         mapa: " + JsonSimple.serializar(ms.aJson(), false));
        ok(ms.getTitulo().equals("Redes de computadoras") && ms.getRamas().size() >= 2
                && ms.getRamas().get(0).getSubramas().size() == 4, "simulador: mapa con ramas de lista y conceptos");
        Infografia is = sim.generarInfografia(TEXTO, Collections.<ArchivoContexto>emptyList());
        System.out.println("         infografía: " + JsonSimple.serializar(is.aJson(), false));
        ok(is.getDatosClave().size() >= 2 && !is.getSecciones().isEmpty() && !is.getConclusion().isEmpty(), "simulador: infografía completa");
        ok(lanza(() -> sim.generarMapaMental("hola", Collections.<ArchivoContexto>emptyList())), "simulador: texto insuficiente -> error claro");

        // ---------- Enrutador
        List<String> conf = Arrays.asList("openrouter/free", "openai/gpt-4o");
        List<String> cat = Arrays.asList("meta-llama/llama-3.2-3b-instruct:free", "google/gemma-3-27b-it:free",
                "qwen/qwen3-235b-a22b:free", "qwen/qwen-2.5-coder-32b-instruct:free", "mistralai/mistral-small-3.1-24b-instruct:free");
        List<String> visual = EnrutadorModelos.ordenar(TipoMaterial.MAPA_MENTAL, conf, cat);
        System.out.println("         visual: " + visual);
        ok(visual.equals(Arrays.asList("qwen/qwen3-235b-a22b:free", "google/gemma-3-27b-it:free", "openrouter/free")), "enrutador visual: grandes del catálogo y luego configurados");
        ok(EnrutadorModelos.ordenar(TipoMaterial.FLASHCARDS, conf, cat).equals(Arrays.asList("openrouter/free")), "enrutador plano: configurados, sin pago");
        ok(EnrutadorModelos.ordenar(TipoMaterial.INFOGRAFIA, Arrays.asList("x/pago"), Collections.<String>emptyList()).equals(Arrays.asList("openrouter/free")), "enrutador sin gratis -> openrouter/free");
        ok(EnrutadorModelos.esPequeno("meta-llama/llama-3.2-3b-instruct:free") && !EnrutadorModelos.esPequeno("qwen/qwen3-235b-a22b:free")
                && !EnrutadorModelos.esPequeno("google/gemma-3-27b-it:free"), "detecta modelos pequeños");

        // ---------- Agente con respaldo
        GeneradorMaterial roto = new GeneradorMaterial() {
            public List<Flashcard> generarFlashcards(String t, int c) { throw new ExcepcionIA("Sin conexión a Internet", false); }
            public List<PreguntaExamen> generarExamen(String t, int c) { return Collections.emptyList(); }
            public MapaMental generarMapaMental(String t, List<ArchivoContexto> x) { throw new ExcepcionIA("429", true); }
            public String getNombre() { return "OpenRouter (falso)"; }
            public boolean esSimulado() { return false; }
        };
        AgenteEstudio agente = new AgenteEstudio(roto, sim);
        AgenteEstudio.Resultado r1 = agente.ejecutar(TipoMaterial.MAPA_MENTAL, TEXTO, 1, null);
        ok(r1.usoRespaldo && r1.mapaMental != null && r1.aviso.contains("429") && r1.motor.equals("Simulador local"), "agente: mapa con respaldo y aviso");
        AgenteEstudio.Resultado r2 = agente.ejecutar(TipoMaterial.EXAMEN, TEXTO, 3, null);
        ok(r2.usoRespaldo && r2.preguntas.size() == 3, "agente: lista vacía del principal -> respaldo");
        AgenteEstudio.Resultado r3 = new AgenteEstudio(null, sim).ejecutar(TipoMaterial.INFOGRAFIA, TEXTO, 1, null);
        ok(!r3.usoRespaldo && r3.infografia != null && r3.aviso == null && !r3.estaVacio(), "agente sin clave: simulador directo");
        ok(AgenteEstudio.crear(ConfiguracionIA.desdePropiedades(new Properties())).esSimulado(), "agente sin API key = simulado");

        // ---------- OpenRouter con cliente falso
        final List<String> llamados = new ArrayList<>();
        Properties p = new Properties(); p.setProperty("openrouter.api_key", "sk-or-v1-prueba");
        ConfiguracionIA cfg = ConfiguracionIA.desdePropiedades(p);
        ClienteOpenRouter falso = new ClienteOpenRouter(cfg) {
            @Override public Respuesta completar(String modelo, String sis, String usr, List<ArchivoContexto> pdfs) {
                llamados.add(modelo);
                if (modelo.startsWith("qwen")) return new Respuesta("<think>...</think>```json\n{\"titulo\":\"Sin ramas\",\"ramas\":[]}\n```", modelo);
                return new Respuesta("Aquí está: {\"titulo\":\"Redes\",\"ramas\":[{\"titulo\":\"OSI\",\"subramas\":[{\"titulo\":\"Física\",\"detalle\":\"Bits\"}]}]}", modelo);
            }
            @Override public List<String> listarModelosGratis() { return Arrays.asList("qwen/qwen3-235b-a22b:free", "google/gemma-3-27b-it:free"); }
        };
        GeneradorOpenRouter or = new GeneradorOpenRouter(cfg, falso);
        MapaMental mo = or.generarMapaMental(TEXTO, Collections.<ArchivoContexto>emptyList());
        ok(mo.getTitulo().equals("Redes") && llamados.equals(Arrays.asList("qwen/qwen3-235b-a22b:free", "google/gemma-3-27b-it:free")),
                "OpenRouter: JSON inválido de qwen -> prueba gemma (orden del enrutador) " + llamados);
        ok(or.getNombre().contains("gemma"), "OpenRouter informa el modelo que respondió");
        llamados.clear();
        try { or.generarFlashcards("texto de prueba con suficientes palabras", 1); } catch (ExcepcionIA esperado) { }
        ok(llamados.get(0).equals("openrouter/free"), "flashcards siguen usando openrouter/free primero");

        return comprobador.terminar();
    }

    static boolean lanza(Runnable r) {
        try { r.run(); return false; } catch (RuntimeException e) { return true; }
    }
}
