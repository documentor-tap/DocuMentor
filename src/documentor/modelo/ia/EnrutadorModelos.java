package documentor.modelo.ia;

import documentor.modelo.TipoMaterial;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Elige el orden en que se prueban los modelos GRATUITOS de OpenRouter según la herramienta
 * (Sprint 5 · DM-93).
 *
 * <ul>
 *   <li><b>Flashcards y examen</b> (listas planas): primero los modelos configurados
 *       (por defecto el enrutador {@code openrouter/free}); el catálogo solo como respaldo.</li>
 *   <li><b>Mapa mental e infografía</b> (JSON anidado): primero los modelos grandes del catálogo
 *       que siguen bien formatos estrictos (qwen, llama 70B, gemma 27B, mistral small...), después
 *       los configurados. Los modelos pequeños (1B–8B) van al final porque suelen romper el JSON.</li>
 * </ul>
 * Nunca devuelve un modelo de pago: todo pasa por {@link ConfiguracionIA#esModeloGratis(String)}.
 *
 * <p>Tarea DM-93 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class EnrutadorModelos {

    /** Máximo de modelos que se prueban en una petición (los gratis pueden tardar). */
    public static final int MAXIMO_MODELOS = 5;
    /** Modelos del catálogo que se anteponen para las herramientas visuales. */
    private static final int MAXIMO_PREFERIDOS_CATALOGO = 2;

    /** Familias que mejor respetan JSON anidado, de mejor a peor. */
    private static final String[] FAMILIAS_ESTRUCTURADAS = {
        "qwen3", "qwen-2.5-72b", "qwen", "llama-3.3-70b", "llama-3.1-70b", "gemma-3-27b", "mistral-small",
        "deepseek", "gpt-oss", "glm", "llama", "gemma", "mistral"
    };

    private EnrutadorModelos() {
    }

    /**
     * @param tipo        herramienta solicitada
     * @param configurados modelos de {@code openrouter.modelos}
     * @param catalogo    modelos {@code :free} descubiertos (puede estar vacío si no se consultó)
     * @return modelos gratuitos sin repetir, en el orden en que conviene probarlos
     */
    public static List<String> ordenar(TipoMaterial tipo, List<String> configurados, List<String> catalogo) {
        List<String> gratisConfigurados = soloGratis(configurados);
        List<String> gratisCatalogo = soloGratis(catalogo);
        Set<String> orden = new LinkedHashSet<>();
        if (tipo != null && tipo.esVisual()) {
            List<String> candidatos = new ArrayList<>(gratisCatalogo);
            Collections.sort(candidatos, new Comparator<String>() {
                @Override
                public int compare(String a, String b) {
                    return Integer.compare(puntuarEstructurado(a), puntuarEstructurado(b));
                }
            });
            for (String modelo : candidatos) {
                if (orden.size() >= MAXIMO_PREFERIDOS_CATALOGO || esPequeno(modelo)) {
                    break;
                }
                orden.add(modelo);
            }
            orden.addAll(gratisConfigurados);
        } else {
            orden.addAll(gratisConfigurados);
        }
        if (orden.isEmpty()) {
            orden.add(ConfiguracionIA.ROUTER_GRATIS);
        }
        List<String> resultado = new ArrayList<>(orden);
        return resultado.size() > MAXIMO_MODELOS ? new ArrayList<>(resultado.subList(0, MAXIMO_MODELOS)) : resultado;
    }

    /** {@code true} si conviene consultar el catálogo antes de la primera petición. */
    public static boolean necesitaCatalogo(TipoMaterial tipo) {
        return tipo != null && tipo.esVisual();
    }

    /** Menor = mejor para JSON anidado. */
    static int puntuarEstructurado(String modelo) {
        String id = modelo.toLowerCase(Locale.ROOT);
        int base = FAMILIAS_ESTRUCTURADAS.length + 1;
        for (int i = 0; i < FAMILIAS_ESTRUCTURADAS.length; i++) {
            if (id.contains(FAMILIAS_ESTRUCTURADAS[i])) {
                base = i;
                break;
            }
        }
        if (id.matches(".*(code|coder|vision|-vl|omni|audio|guard|safety).*")) {
            base += 20;
        }
        return base + (esPequeno(id) ? 10 : 0);
    }

    /** Modelos de 1B a 9B parámetros: rápidos, pero rompen con frecuencia el JSON anidado. */
    static boolean esPequeno(String modelo) {
        return modelo.toLowerCase(Locale.ROOT).matches(".*[^0-9.](0\\.\\d|[1-9])(\\.\\d)?b(\\b|[-:]).*");
    }

    private static List<String> soloGratis(List<String> modelos) {
        List<String> gratis = new ArrayList<>();
        if (modelos != null) {
            for (String modelo : modelos) {
                if (modelo != null && ConfiguracionIA.esModeloGratis(modelo.trim())) {
                    gratis.add(modelo.trim());
                }
            }
        }
        return gratis;
    }
}
