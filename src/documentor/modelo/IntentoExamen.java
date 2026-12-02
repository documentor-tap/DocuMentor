package documentor.modelo;

/**
 * Resultado de un intento terminado del examen de un {@link CuadernoEstudio}. Alimenta el
 * historial de puntajes que se sincroniza con la tabla {@code historial_examenes} (DM-86).
 *
 * <p>Tarea DM-84 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class IntentoExamen {

    private final long fecha;
    private final int aciertos;
    private final int totalPreguntas;
    private boolean sincronizado;

    public IntentoExamen(long fecha, int aciertos, int totalPreguntas, boolean sincronizado) {
        if (totalPreguntas <= 0) {
            throw new IllegalArgumentException("Un intento debe tener al menos una pregunta.");
        }
        if (aciertos < 0 || aciertos > totalPreguntas) {
            throw new IllegalArgumentException("Aciertos fuera de rango: " + aciertos + " de " + totalPreguntas);
        }
        this.fecha = fecha;
        this.aciertos = aciertos;
        this.totalPreguntas = totalPreguntas;
        this.sincronizado = sincronizado;
    }

    public long getFecha() {
        return fecha;
    }

    public int getAciertos() {
        return aciertos;
    }

    public int getTotalPreguntas() {
        return totalPreguntas;
    }

    /** Porcentaje con dos decimales, como la columna {@code numeric(5,2)} de Supabase. */
    public double getPorcentaje() {
        return Math.round(aciertos * 10000.0 / totalPreguntas) / 100.0;
    }

    public boolean isSincronizado() {
        return sincronizado;
    }

    public void marcarSincronizado() {
        sincronizado = true;
    }
}
