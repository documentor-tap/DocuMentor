package documentor.modelo.ia;

import documentor.modelo.ArchivoContexto;
import documentor.modelo.Flashcard;
import documentor.modelo.GeneradorMaterial;
import documentor.modelo.Infografia;
import documentor.modelo.MapaMental;
import documentor.modelo.PreguntaExamen;
import documentor.modelo.SimuladorIA;
import documentor.modelo.TipoMaterial;
import java.util.Collections;
import java.util.List;

/**
 * Agente orquestador de DocuMentor (Sprint 5 · DM-92). Es el único punto por el que el
 * Controlador pide material de estudio, sea cual sea la herramienta:
 * {@link TipoMaterial#FLASHCARDS}, {@link TipoMaterial#EXAMEN}, {@link TipoMaterial#MAPA_MENTAL}
 * o {@link TipoMaterial#INFOGRAFIA}.
 *
 * <ol>
 *   <li>Con API key usa el motor en línea ({@link GeneradorOpenRouter}), que elige el modelo
 *       {@code :free} adecuado para la herramienta mediante {@link EnrutadorModelos} y valida que
 *       la respuesta cumpla el contrato JSON.</li>
 *   <li>Si no hay clave, no hay Internet o ningún modelo responde con JSON válido, usa el
 *       {@link SimuladorIA} local y lo informa en {@link Resultado#aviso}.</li>
 * </ol>
 * Puede tardar (red): el Controlador siempre lo llama desde un {@code SwingWorker}.
 *
 * <p>Tarea DM-92 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class AgenteEstudio {

    /** Resultado de una petición al agente: solo uno de los cuatro contenidos viene lleno. */
    public static final class Resultado {
        public final TipoMaterial tipo;
        public final List<Flashcard> flashcards;
        public final List<PreguntaExamen> preguntas;
        public final MapaMental mapaMental;
        public final Infografia infografia;
        /** Motor que produjo el contenido (p. ej. "OpenRouter (gratis) · qwen/..."). */
        public final String motor;
        /** {@code true} si se usó el simulador local porque falló el motor en línea. */
        public final boolean usoRespaldo;
        /** Aviso para el usuario o {@code null}. */
        public final String aviso;

        Resultado(TipoMaterial tipo, Object contenido, String motor, boolean usoRespaldo, String aviso) {
            this.tipo = tipo;
            this.flashcards = tipo == TipoMaterial.FLASHCARDS ? convertirLista(contenido, Flashcard.class) : null;
            this.preguntas = tipo == TipoMaterial.EXAMEN ? convertirLista(contenido, PreguntaExamen.class) : null;
            this.mapaMental = tipo == TipoMaterial.MAPA_MENTAL ? (MapaMental) contenido : null;
            this.infografia = tipo == TipoMaterial.INFOGRAFIA ? (Infografia) contenido : null;
            this.motor = motor;
            this.usoRespaldo = usoRespaldo;
            this.aviso = aviso;
        }

        @SuppressWarnings("unchecked")
        private static <T> List<T> convertirLista(Object contenido, Class<T> clase) {
            return contenido == null ? Collections.<T>emptyList() : (List<T>) contenido;
        }

        /** {@code true} si no se generó nada útil. */
        public boolean estaVacio() {
            switch (tipo) {
                case FLASHCARDS:
                    return flashcards.isEmpty();
                case EXAMEN:
                    return preguntas.isEmpty();
                case MAPA_MENTAL:
                    return mapaMental == null;
                default:
                    return infografia == null;
            }
        }
    }

    private final GeneradorMaterial principal;   // null = solo simulador
    private final GeneradorMaterial respaldo;

    public AgenteEstudio(GeneradorMaterial principal, GeneradorMaterial respaldo) {
        if (respaldo == null) {
            throw new IllegalArgumentException("El agente necesita un generador de respaldo.");
        }
        this.principal = principal;
        this.respaldo = respaldo;
    }

    /** Con API key: OpenRouter + simulador de respaldo; sin API key: solo el simulador. */
    public static AgenteEstudio crear(ConfiguracionIA configuracion) {
        GeneradorMaterial enLinea = configuracion != null && configuracion.tieneClave()
                ? new GeneradorOpenRouter(configuracion) : null;
        return new AgenteEstudio(enLinea, new SimuladorIA());
    }

    // ------------------------------------------------------------------ Petición

    /**
     * Genera el material de la herramienta pedida.
     * @param cantidad elementos para flashcards/examen (se ignora en las herramientas visuales)
     * @throws RuntimeException si ni el motor en línea ni el simulador pueden generarlo
     */
    public Resultado ejecutar(TipoMaterial tipo, String texto, int cantidad, List<ArchivoContexto> contextos) {
        List<ArchivoContexto> pdfs = contextos == null ? Collections.<ArchivoContexto>emptyList() : contextos;
        if (principal != null) {
            try {
                Object contenido = invocar(principal, tipo, texto, cantidad, pdfs);
                if (!vacio(contenido)) {
                    return new Resultado(tipo, contenido, principal.getNombre(), false, principal.consumirAviso());
                }
                throw new ExcepcionIA("la IA no devolvió elementos válidos", true);
            } catch (RuntimeException e) {
                String avisoPrincipal = principal.consumirAviso();
                Object contenido = invocar(respaldo, tipo, texto, cantidad, pdfs);
                String motivo = "No se pudo usar la IA en línea, así que el material se generó con el simulador local.\n\n"
                        + "Motivo: " + (e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
                return new Resultado(tipo, contenido, respaldo.getNombre(), true,
                        avisoPrincipal == null ? motivo : avisoPrincipal + "\n\n" + motivo);
            }
        }
        return new Resultado(tipo, invocar(respaldo, tipo, texto, cantidad, pdfs), respaldo.getNombre(), false, null);
    }

    private static Object invocar(GeneradorMaterial motor, TipoMaterial tipo, String texto, int cantidad,
                                  List<ArchivoContexto> pdfs) {
        switch (tipo) {
            case FLASHCARDS:
                return motor.generarFlashcards(texto, cantidad, pdfs);
            case EXAMEN:
                return motor.generarExamen(texto, cantidad, pdfs);
            case MAPA_MENTAL:
                return motor.generarMapaMental(texto, pdfs);
            default:
                return motor.generarInfografia(texto, pdfs);
        }
    }

    private static boolean vacio(Object contenido) {
        return contenido == null || (contenido instanceof List && ((List<?>) contenido).isEmpty());
    }

    // ------------------------------------------------------------------ Información del motor

    /** Motor que se intenta primero (OpenRouter si hay clave; si no, el simulador). */
    private GeneradorMaterial motorActivo() {
        return principal != null ? principal : respaldo;
    }

    public int calcularMaximo(String texto, List<ArchivoContexto> contextos) {
        return motorActivo().calcularMaximo(texto, contextos);
    }

    public boolean leePdfCompletos() {
        return motorActivo().leePdfCompletos();
    }

    public boolean esSimulado() {
        return principal == null;
    }

    public String getNombre() {
        return motorActivo().getNombre();
    }
}
