package documentor.modelo.persistencia;

import documentor.modelo.CuadernoEstudio;
import documentor.modelo.Flashcard;
import documentor.modelo.IntentoExamen;
import documentor.modelo.PreguntaExamen;
import documentor.modelo.ReferenciaContexto;
import documentor.modelo.ia.JsonSimple;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Convierte un {@link CuadernoEstudio} en el árbol {@code Map}/{@code List} que escribe
 * {@code JsonSimple} y viceversa. Las fechas van en ISO-8601 UTC (p. ej.
 * {@code 2026-11-29T21:40:00Z}), formato que Supabase acepta directo en {@code timestamptz}.
 *
 * <p>Al leer es tolerante: si una tarjeta o pregunta está dañada se omite y el resto del
 * cuaderno se recupera, en lugar de perderlo completo.</p>
 *
 * <p>Tarea DM-85 · área asignada: Brian Alexis Godínez Cruz (BG).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class ConvertidorCuaderno {

    private ConvertidorCuaderno() {
    }

    // ------------------------------------------------------------------ Cuaderno → JSON

    public static Map<String, Object> aMapa(CuadernoEstudio cuaderno) {
        Map<String, Object> raiz = new LinkedHashMap<>();
        raiz.put("version", CuadernoEstudio.VERSION_FORMATO);
        raiz.put("id", cuaderno.getId());
        raiz.put("titulo", cuaderno.getTitulo());
        raiz.put("creadoEn", fecha(cuaderno.getCreadoEn()));
        raiz.put("actualizadoEn", fecha(cuaderno.getActualizadoEn()));

        if (cuaderno.getNombreDocumento() == null) {
            raiz.put("documento", null);
        } else {
            Map<String, Object> documento = new LinkedHashMap<>();
            documento.put("nombre", cuaderno.getNombreDocumento());
            documento.put("ruta", cuaderno.getRutaDocumento());
            documento.put("texto", cuaderno.getTextoDocumento());
            raiz.put("documento", documento);
        }

        List<Object> contextos = new ArrayList<>();
        for (ReferenciaContexto referencia : cuaderno.getContextos()) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("nombre", referencia.getNombre());
            mapa.put("ruta", referencia.getRuta());
            mapa.put("tamanoBytes", referencia.getTamanoBytes());
            mapa.put("modificadoEn", fecha(referencia.getModificadoEn()));
            contextos.add(mapa);
        }
        raiz.put("contextos", contextos);

        List<Object> flashcards = new ArrayList<>();
        for (Flashcard flashcard : cuaderno.getFlashcards()) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("pregunta", flashcard.getPregunta());
            mapa.put("respuesta", flashcard.getRespuesta());
            flashcards.add(mapa);
        }
        raiz.put("flashcards", flashcards);

        List<Object> examen = new ArrayList<>();
        for (PreguntaExamen pregunta : cuaderno.getPreguntas()) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("enunciado", pregunta.getEnunciado());
            mapa.put("opciones", new ArrayList<Object>(pregunta.getOpciones()));
            mapa.put("correcta", pregunta.getIndiceCorrecto());
            mapa.put("seleccionada", pregunta.isConfirmada() ? pregunta.getIndiceSeleccionado() : -1);
            examen.add(mapa);
        }
        raiz.put("examen", examen);

        raiz.put("mapaMental", cuaderno.getMapaMental());
        raiz.put("infografia", cuaderno.getInfografia());

        List<Object> intentos = new ArrayList<>();
        for (IntentoExamen intento : cuaderno.getIntentos()) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("fecha", fecha(intento.getFecha()));
            mapa.put("aciertos", intento.getAciertos());
            mapa.put("total", intento.getTotalPreguntas());
            mapa.put("sincronizado", intento.isSincronizado());
            intentos.add(mapa);
        }
        raiz.put("intentos", intentos);
        return raiz;
    }

    // ------------------------------------------------------------------ JSON → Cuaderno

    /**
     * @throws IllegalArgumentException si falta el id o el título, o si la versión es más nueva
     *                                  que la que entiende esta aplicación
     */
    public static CuadernoEstudio desdeMapa(Object json) {
        Map<String, Object> raiz = comoMapa(json);
        if (raiz == null) {
            throw new IllegalArgumentException("El cuaderno no es un objeto JSON.");
        }
        int version = entero(raiz.get("version"), 1);
        if (version > CuadernoEstudio.VERSION_FORMATO) {
            throw new IllegalArgumentException("El cuaderno se guardó con una versión más nueva de DocuMentor (formato "
                    + version + ").");
        }
        long creado = leerFecha(raiz.get("creadoEn"), 0L);
        CuadernoEstudio cuaderno = new CuadernoEstudio(texto(raiz.get("id")), texto(raiz.get("titulo")),
                creado, leerFecha(raiz.get("actualizadoEn"), creado));

        Map<String, Object> documento = comoMapa(raiz.get("documento"));
        if (documento != null && texto(documento.get("nombre")) != null) {
            cuaderno.restaurarDocumento(texto(documento.get("nombre")), texto(documento.get("ruta")),
                    texto(documento.get("texto")));
        }

        for (Object elemento : comoLista(raiz.get("contextos"))) {
            Map<String, Object> mapa = comoMapa(elemento);
            if (mapa == null || texto(mapa.get("ruta")) == null) {
                continue;
            }
            cuaderno.agregarContexto(new ReferenciaContexto(texto(mapa.get("nombre")), texto(mapa.get("ruta")),
                    largo(mapa.get("tamanoBytes"), 0L), leerFecha(mapa.get("modificadoEn"), 0L)));
        }

        List<Flashcard> flashcards = new ArrayList<>();
        for (Object elemento : comoLista(raiz.get("flashcards"))) {
            Map<String, Object> mapa = comoMapa(elemento);
            try {
                if (mapa != null) {
                    flashcards.add(new Flashcard(texto(mapa.get("pregunta")), texto(mapa.get("respuesta"))));
                }
            } catch (IllegalArgumentException omitida) {
                // tarjeta dañada: se omite
            }
        }
        cuaderno.reemplazarFlashcards(flashcards);

        List<PreguntaExamen> preguntas = new ArrayList<>();
        for (Object elemento : comoLista(raiz.get("examen"))) {
            PreguntaExamen pregunta = leerPregunta(comoMapa(elemento));
            if (pregunta != null) {
                preguntas.add(pregunta);
            }
        }
        cuaderno.reemplazarPreguntas(preguntas);

        cuaderno.setMapaMental(comoMapa(raiz.get("mapaMental")));
        cuaderno.setInfografia(comoMapa(raiz.get("infografia")));

        for (Object elemento : comoLista(raiz.get("intentos"))) {
            Map<String, Object> mapa = comoMapa(elemento);
            try {
                if (mapa != null) {
                    cuaderno.restaurarIntento(new IntentoExamen(leerFecha(mapa.get("fecha"), 0L),
                            entero(mapa.get("aciertos"), -1), entero(mapa.get("total"), 0),
                            Boolean.TRUE.equals(mapa.get("sincronizado"))));
                }
            } catch (IllegalArgumentException omitido) {
                // intento dañado: se omite
            }
        }
        return cuaderno;
    }

    private static PreguntaExamen leerPregunta(Map<String, Object> mapa) {
        if (mapa == null) {
            return null;
        }
        List<String> opciones = new ArrayList<>();
        for (Object opcion : comoLista(mapa.get("opciones"))) {
            opciones.add(texto(opcion));
        }
        try {
            PreguntaExamen pregunta = new PreguntaExamen(texto(mapa.get("enunciado")), opciones,
                    entero(mapa.get("correcta"), -1));
            int seleccionada = entero(mapa.get("seleccionada"), -1);
            if (seleccionada >= 0 && seleccionada < PreguntaExamen.NUMERO_OPCIONES) {
                pregunta.responder(seleccionada);
            }
            return pregunta;
        } catch (IllegalArgumentException omitida) {
            return null;   // pregunta dañada: se omite
        }
    }

    /**
     * Copia profunda e independiente del cuaderno. El Controlador la toma en el EDT y la
     * guarda en segundo plano, así la interfaz puede seguir modificando el original.
     */
    public static CuadernoEstudio copiar(CuadernoEstudio cuaderno) {
        return desdeMapa(JsonSimple.parsear(JsonSimple.serializar(aMapa(cuaderno), false)));
    }

    // ------------------------------------------------------------------ Utilidades

    static String fecha(long milisegundos) {
        return Instant.ofEpochMilli(milisegundos).toString();
    }

    static long leerFecha(Object valor, long porDefecto) {
        if (valor instanceof String) {
            try {
                return Instant.parse((String) valor).toEpochMilli();
            } catch (DateTimeParseException e) {
                return porDefecto;
            }
        }
        if (valor instanceof Number) {
            return ((Number) valor).longValue();
        }
        return porDefecto;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> comoMapa(Object valor) {
        return valor instanceof Map ? (Map<String, Object>) valor : null;
    }

    @SuppressWarnings("unchecked")
    static List<Object> comoLista(Object valor) {
        return valor instanceof List ? (List<Object>) valor : new ArrayList<Object>();
    }

    static String texto(Object valor) {
        return valor == null ? null : String.valueOf(valor);
    }

    static int entero(Object valor, int porDefecto) {
        return valor instanceof Number ? ((Number) valor).intValue() : porDefecto;
    }

    static long largo(Object valor, long porDefecto) {
        return valor instanceof Number ? ((Number) valor).longValue() : porDefecto;
    }
}
