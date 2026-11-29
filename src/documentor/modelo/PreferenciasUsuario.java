package documentor.modelo;

/**
 * Preferencias visuales del usuario (Sprint 5). Se guardan en
 * {@code ~/.documentor/preferencias.json} y se respaldan en la tabla
 * {@code preferencias_usuario} de Supabase (DM-86). Los valores de texto coinciden con los
 * que espera la tabla: tema {@code oscuro|claro} y densidad {@code comoda|compacta}.
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class PreferenciasUsuario {

    public static final String TEMA_OSCURO = "oscuro";
    public static final String TEMA_CLARO = "claro";
    public static final String DENSIDAD_COMODA = "comoda";
    public static final String DENSIDAD_COMPACTA = "compacta";
    public static final double ESCALA_MINIMA = 0.85;
    public static final double ESCALA_MAXIMA = 1.40;

    private String tema = TEMA_OSCURO;
    private double escalaFuente = 1.0;
    private String densidad = DENSIDAD_COMODA;
    private String modeloPreferido;
    private long actualizadoEn;

    public String getTema() {
        return tema;
    }

    public void setTema(String tema) {
        this.tema = TEMA_CLARO.equals(tema) ? TEMA_CLARO : TEMA_OSCURO;
    }

    public boolean isTemaOscuro() {
        return TEMA_OSCURO.equals(tema);
    }

    public double getEscalaFuente() {
        return escalaFuente;
    }

    /** Se limita a [{@value #ESCALA_MINIMA}, {@value #ESCALA_MAXIMA}] con dos decimales. */
    public void setEscalaFuente(double escala) {
        double valor = Double.isNaN(escala) ? 1.0 : Math.max(ESCALA_MINIMA, Math.min(ESCALA_MAXIMA, escala));
        this.escalaFuente = Math.round(valor * 100.0) / 100.0;
    }

    public String getDensidad() {
        return densidad;
    }

    public void setDensidad(String densidad) {
        this.densidad = DENSIDAD_COMPACTA.equals(densidad) ? DENSIDAD_COMPACTA : DENSIDAD_COMODA;
    }

    public boolean isCompacta() {
        return DENSIDAD_COMPACTA.equals(densidad);
    }

    /** Modelo {@code :free} preferido por el usuario, o {@code null} para dejar elegir al enrutador. */
    public String getModeloPreferido() {
        return modeloPreferido;
    }

    public void setModeloPreferido(String modelo) {
        this.modeloPreferido = modelo == null || modelo.trim().isEmpty() ? null : modelo.trim();
    }

    public long getActualizadoEn() {
        return actualizadoEn;
    }

    public void setActualizadoEn(long actualizadoEn) {
        this.actualizadoEn = actualizadoEn;
    }

    public void marcarActualizado() {
        actualizadoEn = Math.max(System.currentTimeMillis(), actualizadoEn + 1);
    }
}
