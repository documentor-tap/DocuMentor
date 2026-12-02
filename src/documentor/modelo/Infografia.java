package documentor.modelo;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Infografía generada por el agente (Sprint 5). Respeta exactamente el contrato JSON:
 * <pre>
 * { "titulo": "...", "subtitulo": "...",
 *   "datosClave": [ { "valor": "85%", "etiqueta": "Dato relevante" } ],
 *   "secciones":  [ { "titulo": "Bloque 1", "puntos": ["Idea 1", "Idea 2"] } ],
 *   "conclusion": "Resumen ejecutivo en una oración." }
 * </pre>
 *
 * <p>Tarea DM-92 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class Infografia {

    public static final int MAXIMO_DATOS = 4;
    public static final int MAXIMO_SECCIONES = 6;
    public static final int MAXIMO_PUNTOS = 6;

    /** Dato destacado (KPI). */
    public static final class DatoClave {
        private final String valor;
        private final String etiqueta;

        public DatoClave(String valor, String etiqueta) {
            this.valor = Textos.recortar(Textos.requerido(valor, "El valor del dato clave"), 14);
            this.etiqueta = Textos.recortar(Textos.requerido(etiqueta, "La etiqueta del dato clave"), 90);
        }

        public String getValor() {
            return valor;
        }

        public String getEtiqueta() {
            return etiqueta;
        }
    }

    /** Bloque con título y viñetas (comparativa o pasos). */
    public static final class Seccion {
        private final String titulo;
        private final List<String> puntos;

        public Seccion(String titulo, List<String> puntos) {
            this.titulo = Textos.recortar(Textos.requerido(titulo, "El título de la sección"), 70);
            List<String> limpios = new ArrayList<>();
            if (puntos != null) {
                for (String punto : puntos) {
                    if (punto != null && !punto.trim().isEmpty() && limpios.size() < MAXIMO_PUNTOS) {
                        limpios.add(Textos.recortar(punto.replaceAll("\\s+", " ").trim(), 180));
                    }
                }
            }
            if (limpios.isEmpty()) {
                throw new IllegalArgumentException("La sección «" + this.titulo + "» no tiene puntos.");
            }
            this.puntos = Collections.unmodifiableList(limpios);
        }

        public String getTitulo() {
            return titulo;
        }

        public List<String> getPuntos() {
            return puntos;
        }
    }

    private final String titulo;
    private final String subtitulo;
    private final List<DatoClave> datosClave;
    private final List<Seccion> secciones;
    private final String conclusion;

    /** @throws IllegalArgumentException si falta el título o no hay ninguna sección válida */
    public Infografia(String titulo, String subtitulo, List<DatoClave> datosClave, List<Seccion> secciones,
                      String conclusion) {
        this.titulo = Textos.recortar(Textos.requerido(titulo, "El título de la infografía"), 90);
        this.subtitulo = Textos.recortar(subtitulo == null ? "" : subtitulo.trim(), 140);
        this.datosClave = Collections.unmodifiableList(limitar(datosClave, MAXIMO_DATOS));
        if (secciones == null || secciones.isEmpty()) {
            throw new IllegalArgumentException("La infografía necesita al menos una sección.");
        }
        this.secciones = Collections.unmodifiableList(limitar(secciones, MAXIMO_SECCIONES));
        this.conclusion = Textos.recortar(conclusion == null ? "" : conclusion.trim(), 280);
    }

    private static <T> List<T> limitar(List<T> lista, int maximo) {
        List<T> copia = new ArrayList<>(lista == null ? Collections.<T>emptyList() : lista);
        return copia.size() > maximo ? new ArrayList<>(copia.subList(0, maximo)) : copia;
    }

    public String getTitulo() {
        return titulo;
    }

    public String getSubtitulo() {
        return subtitulo;
    }

    public List<DatoClave> getDatosClave() {
        return datosClave;
    }

    public List<Seccion> getSecciones() {
        return secciones;
    }

    public String getConclusion() {
        return conclusion;
    }

    // ------------------------------------------------------------------ JSON (contrato)

    /** @throws IllegalArgumentException si falta el título o no hay secciones válidas */
    public static Infografia desdeJson(Object json) {
        Map<?, ?> raiz = Textos.comoMapa(json);
        if (raiz == null) {
            throw new IllegalArgumentException("La infografía no es un objeto JSON.");
        }
        List<DatoClave> datos = new ArrayList<>();
        for (Object elemento : Textos.comoLista(raiz.get("datosClave"))) {
            Map<?, ?> dato = Textos.comoMapa(elemento);
            if (dato != null && !Textos.texto(dato.get("valor")).isEmpty()
                    && !Textos.texto(dato.get("etiqueta")).isEmpty()) {
                datos.add(new DatoClave(Textos.texto(dato.get("valor")), Textos.texto(dato.get("etiqueta"))));
            }
        }
        List<Seccion> secciones = new ArrayList<>();
        for (Object elemento : Textos.comoLista(raiz.get("secciones"))) {
            Map<?, ?> seccion = Textos.comoMapa(elemento);
            if (seccion == null || Textos.texto(seccion.get("titulo")).isEmpty()) {
                continue;
            }
            List<String> puntos = new ArrayList<>();
            for (Object punto : Textos.comoLista(seccion.get("puntos"))) {
                puntos.add(Textos.texto(punto));
            }
            try {
                secciones.add(new Seccion(Textos.texto(seccion.get("titulo")), puntos));
            } catch (IllegalArgumentException sinPuntos) {
                // sección vacía: se omite
            }
        }
        return new Infografia(Textos.texto(raiz.get("titulo")), Textos.texto(raiz.get("subtitulo")), datos,
                secciones, Textos.texto(raiz.get("conclusion")));
    }

    public Map<String, Object> aJson() {
        Map<String, Object> raiz = new LinkedHashMap<>();
        raiz.put("titulo", titulo);
        raiz.put("subtitulo", subtitulo);
        List<Object> datos = new ArrayList<>();
        for (DatoClave dato : datosClave) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("valor", dato.getValor());
            mapa.put("etiqueta", dato.getEtiqueta());
            datos.add(mapa);
        }
        raiz.put("datosClave", datos);
        List<Object> listaSecciones = new ArrayList<>();
        for (Seccion seccion : secciones) {
            Map<String, Object> mapa = new LinkedHashMap<>();
            mapa.put("titulo", seccion.getTitulo());
            mapa.put("puntos", new ArrayList<Object>(seccion.getPuntos()));
            listaSecciones.add(mapa);
        }
        raiz.put("secciones", listaSecciones);
        raiz.put("conclusion", conclusion);
        return raiz;
    }
}
