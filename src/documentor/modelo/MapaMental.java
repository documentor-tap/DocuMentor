package documentor.modelo;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Mapa mental generado por el agente (Sprint 5). Respeta exactamente el contrato JSON
 * acordado para {@code GeneradorOpenRouter}, {@code SimuladorIA} y {@code MapaMentalView}:
 * <pre>
 * { "titulo": "Concepto Central",
 *   "ramas": [ { "titulo": "Rama 1",
 *                "subramas": [ { "titulo": "Subtema A", "detalle": "Explicación de 1 línea" } ] } ] }
 * </pre>
 * Al leer, se descartan ramas y subramas incompletas y se recortan los excesos para que la
 * vista nunca reciba algo que no pueda dibujar.
 *
 * <p>Tarea DM-92 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class MapaMental {

    public static final int MAXIMO_RAMAS = 8;
    public static final int MAXIMO_SUBRAMAS = 6;
    private static final int MAXIMO_TITULO = 80;
    private static final int MAXIMO_DETALLE = 160;

    /** Subtema de una rama. */
    public static final class Subrama {
        private final String titulo;
        private final String detalle;

        public Subrama(String titulo, String detalle) {
            this.titulo = Textos.recortar(Textos.requerido(titulo, "El título del subtema"), MAXIMO_TITULO);
            this.detalle = Textos.recortar(detalle == null ? "" : detalle.trim(), MAXIMO_DETALLE);
        }

        public String getTitulo() {
            return titulo;
        }

        public String getDetalle() {
            return detalle;
        }
    }

    /** Rama principal que sale del nodo central. */
    public static final class Rama {
        private final String titulo;
        private final List<Subrama> subramas;

        public Rama(String titulo, List<Subrama> subramas) {
            this.titulo = Textos.recortar(Textos.requerido(titulo, "El título de la rama"), MAXIMO_TITULO);
            List<Subrama> copia = new ArrayList<>(subramas == null ? Collections.<Subrama>emptyList() : subramas);
            this.subramas = Collections.unmodifiableList(copia.size() > MAXIMO_SUBRAMAS
                    ? new ArrayList<>(copia.subList(0, MAXIMO_SUBRAMAS)) : copia);
        }

        public String getTitulo() {
            return titulo;
        }

        public List<Subrama> getSubramas() {
            return subramas;
        }
    }

    private final String titulo;
    private final List<Rama> ramas;

    /** @throws IllegalArgumentException si no hay título o ninguna rama válida */
    public MapaMental(String titulo, List<Rama> ramas) {
        this.titulo = Textos.recortar(Textos.requerido(titulo, "El título del mapa mental"), MAXIMO_TITULO);
        if (ramas == null || ramas.isEmpty()) {
            throw new IllegalArgumentException("El mapa mental necesita al menos una rama.");
        }
        List<Rama> copia = new ArrayList<>(ramas);
        this.ramas = Collections.unmodifiableList(copia.size() > MAXIMO_RAMAS
                ? new ArrayList<>(copia.subList(0, MAXIMO_RAMAS)) : copia);
    }

    public String getTitulo() {
        return titulo;
    }

    public List<Rama> getRamas() {
        return ramas;
    }

    public int contarSubramas() {
        int total = 0;
        for (Rama rama : ramas) {
            total += rama.getSubramas().size();
        }
        return total;
    }

    // ------------------------------------------------------------------ JSON (contrato)

    /**
     * Lee el contrato JSON (árbol {@code Map}/{@code List} de {@code JsonSimple}).
     * @throws IllegalArgumentException si falta el título o no hay ramas válidas
     */
    public static MapaMental desdeJson(Object json) {
        Map<?, ?> raiz = Textos.comoMapa(json);
        if (raiz == null) {
            throw new IllegalArgumentException("El mapa mental no es un objeto JSON.");
        }
        List<Rama> ramas = new ArrayList<>();
        for (Object elementoRama : Textos.comoLista(raiz.get("ramas"))) {
            Map<?, ?> rama = Textos.comoMapa(elementoRama);
            String tituloRama = rama == null ? "" : Textos.texto(rama.get("titulo"));
            if (tituloRama.isEmpty()) {
                continue;
            }
            List<Subrama> subramas = new ArrayList<>();
            for (Object elementoSub : Textos.comoLista(rama.get("subramas"))) {
                Map<?, ?> sub = Textos.comoMapa(elementoSub);
                String tituloSub = sub == null ? Textos.texto(elementoSub) : Textos.texto(sub.get("titulo"));
                if (!tituloSub.isEmpty()) {
                    subramas.add(new Subrama(tituloSub, sub == null ? "" : Textos.texto(sub.get("detalle"))));
                }
            }
            ramas.add(new Rama(tituloRama, subramas));
        }
        return new MapaMental(Textos.texto(raiz.get("titulo")), ramas);
    }

    public Map<String, Object> aJson() {
        Map<String, Object> raiz = new LinkedHashMap<>();
        raiz.put("titulo", titulo);
        List<Object> listaRamas = new ArrayList<>();
        for (Rama rama : ramas) {
            Map<String, Object> mapaRama = new LinkedHashMap<>();
            mapaRama.put("titulo", rama.getTitulo());
            List<Object> listaSub = new ArrayList<>();
            for (Subrama sub : rama.getSubramas()) {
                Map<String, Object> mapaSub = new LinkedHashMap<>();
                mapaSub.put("titulo", sub.getTitulo());
                mapaSub.put("detalle", sub.getDetalle());
                listaSub.add(mapaSub);
            }
            mapaRama.put("subramas", listaSub);
            listaRamas.add(mapaRama);
        }
        raiz.put("ramas", listaRamas);
        return raiz;
    }
}
