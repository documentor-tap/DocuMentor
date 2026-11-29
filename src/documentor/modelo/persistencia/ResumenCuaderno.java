package documentor.modelo.persistencia;

import documentor.modelo.CuadernoEstudio;

/**
 * Entrada del índice rápido {@code indice.json}: lo que el panel de cuadernos necesita
 * para listar sin abrir cada archivo.
 *
 * <p>Tarea DM-85 · área asignada: Brian Alexis Godínez Cruz (BG).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class ResumenCuaderno {

    private final String id;
    private final String titulo;
    private final long actualizadoEn;
    private final String resumenFuentes;
    private final int totalFlashcards;
    private final int totalPreguntas;

    public ResumenCuaderno(String id, String titulo, long actualizadoEn, String resumenFuentes,
                           int totalFlashcards, int totalPreguntas) {
        this.id = id;
        this.titulo = titulo;
        this.actualizadoEn = actualizadoEn;
        this.resumenFuentes = resumenFuentes == null ? "" : resumenFuentes;
        this.totalFlashcards = Math.max(0, totalFlashcards);
        this.totalPreguntas = Math.max(0, totalPreguntas);
    }

    public static ResumenCuaderno de(CuadernoEstudio cuaderno) {
        return new ResumenCuaderno(cuaderno.getId(), cuaderno.getTitulo(), cuaderno.getActualizadoEn(),
                cuaderno.getResumenFuentes(), cuaderno.getFlashcards().size(), cuaderno.getPreguntas().size());
    }

    public String getId() {
        return id;
    }

    public String getTitulo() {
        return titulo;
    }

    public long getActualizadoEn() {
        return actualizadoEn;
    }

    public String getResumenFuentes() {
        return resumenFuentes;
    }

    public int getTotalFlashcards() {
        return totalFlashcards;
    }

    public int getTotalPreguntas() {
        return totalPreguntas;
    }

    @Override
    public String toString() {
        return titulo;
    }
}
