package documentor.modelo;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * Utilidades de texto y de lectura tolerante del árbol JSON para los contratos del agente
 * ({@link MapaMental} e {@link Infografia}).
 *
 * <p>Tarea DM-92 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
final class Textos {

    private Textos() {
    }

    static String texto(Object valor) {
        if (valor == null) {
            return "";
        }
        if (valor instanceof Double && ((Double) valor) == Math.rint((Double) valor)) {
            return Long.toString(((Double) valor).longValue());   // 1998.0 → "1998"
        }
        return valor.toString().replaceAll("\\s+", " ").trim();
    }

    static String requerido(String valor, String campo) {
        if (valor == null || valor.trim().isEmpty()) {
            throw new IllegalArgumentException(campo + " no puede estar vacío.");
        }
        return valor.replaceAll("\\s+", " ").trim();
    }

    /** Recorta en el último espacio antes del máximo y agrega «…». */
    static String recortar(String valor, int maximo) {
        if (valor.length() <= maximo) {
            return valor;
        }
        int corte = valor.lastIndexOf(' ', maximo - 1);
        return (corte > maximo / 2 ? valor.substring(0, corte) : valor.substring(0, maximo - 1)).trim() + "…";
    }

    static Map<?, ?> comoMapa(Object valor) {
        return valor instanceof Map ? (Map<?, ?>) valor : null;
    }

    static List<?> comoLista(Object valor) {
        return valor instanceof List ? (List<?>) valor : Collections.emptyList();
    }
}
