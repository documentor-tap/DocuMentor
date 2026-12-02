package documentor.modelo;

/**
 * Tipos de material (herramientas) que puede producir el agente de estudio.
 * Sprint 5 agrega el mapa mental y la infografía.
 */
public enum TipoMaterial {
    FLASHCARDS("flashcards", "Flashcards"),
    EXAMEN("examen", "Examen"),
    MAPA_MENTAL("mapa_mental", "Mapa mental"),
    INFOGRAFIA("infografia", "Infografía");

    private final String sufijoArchivo;
    private final String etiqueta;

    TipoMaterial(String sufijoArchivo, String etiqueta) {
        this.sufijoArchivo = sufijoArchivo;
        this.etiqueta = etiqueta;
    }

    public String getSufijoArchivo() {
        return sufijoArchivo;
    }

    /** Nombre para mostrar en pestañas y mensajes. */
    public String getEtiqueta() {
        return etiqueta;
    }

    /** {@code true} para las herramientas visuales que producen un solo objeto estructurado. */
    public boolean esVisual() {
        return this == MAPA_MENTAL || this == INFOGRAFIA;
    }
}
