package documentor;

/** Contador mínimo de verificaciones (las pruebas no dependen de JUnit). */
public final class Comprobador {

    private final String nombre;
    private int correctas;
    private int fallas;

    public Comprobador(String nombre) {
        this.nombre = nombre;
        System.out.println("\n=== " + nombre + " ===");
    }

    public void ok(boolean condicion, String descripcion) {
        System.out.println((condicion ? "  OK     " : "  FALLA  ") + descripcion);
        if (condicion) {
            correctas++;
        } else {
            fallas++;
        }
    }

    /** @return número de fallas */
    public int terminar() {
        System.out.println("  -> " + nombre + ": " + correctas + " correctas, " + fallas + " fallas");
        return fallas;
    }
}
