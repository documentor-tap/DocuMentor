package documentor.modelo.nube;

/**
 * Error al hablar con Supabase. {@link #isSinConexion()} distingue la falta de Internet
 * (se reintenta más tarde en silencio) de un error de configuración o de permisos.
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class ExcepcionNube extends Exception {

    private static final long serialVersionUID = 1L;

    private final boolean sinConexion;

    public ExcepcionNube(String mensaje, boolean sinConexion) {
        super(mensaje);
        this.sinConexion = sinConexion;
    }

    public ExcepcionNube(String mensaje, boolean sinConexion, Throwable causa) {
        super(mensaje, causa);
        this.sinConexion = sinConexion;
    }

    public boolean isSinConexion() {
        return sinConexion;
    }
}
