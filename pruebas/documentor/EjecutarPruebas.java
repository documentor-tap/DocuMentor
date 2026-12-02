package documentor;

/**
 * Ejecuta todas las pruebas automáticas de la v1.2 (DM-96). No necesitan Internet, API key
 * ni Supabase: la nube se prueba contra un servidor PostgREST simulado en localhost.
 *
 * <pre>
 * javac -encoding UTF-8 --release 8 -d out $(find src -name "*.java")
 * javac -encoding UTF-8 --release 8 -cp out -d out_pruebas $(find pruebas -name "*.java")
 * java -cp "out:out_pruebas" documentor.EjecutarPruebas        (Windows: "out;out_pruebas")
 * </pre>
 *
 * Tarea DM-96 · área asignada: Brian Alexis Godínez Cruz (BG). Escrita por Ángel Ismael.
 */
public final class EjecutarPruebas {

    private EjecutarPruebas() {
    }

    public static void main(String[] args) throws Exception {
        int fallas = 0;
        fallas += PruebaPersistencia.ejecutar();
        fallas += PruebaNube.ejecutar();
        fallas += documentor.modelo.ia.PruebaAgente.ejecutar();
        fallas += PruebaPdfMovidos.ejecutar();
        System.out.println();
        System.out.println(fallas == 0 ? "TODAS LAS PRUEBAS PASARON" : "HAY " + fallas + " FALLAS");
        System.exit(fallas == 0 ? 0 : 1);
    }
}
