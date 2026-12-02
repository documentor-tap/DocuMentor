package documentor.modelo;

import java.io.File;

/**
 * Referencia guardada a un PDF de contexto de un {@link CuadernoEstudio}. No guarda los
 * bytes del PDF: solo su ruta, tamaño y fecha de modificación, para avisar al usuario si
 * el archivo se movió o cambió en disco desde que lo agregó.
 *
 * <p>Tarea DM-84 · área asignada: Uriel Martínez Zamora (UM).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public final class ReferenciaContexto {

    /** Situación del archivo en disco respecto a lo guardado. */
    public enum Estado { DISPONIBLE, MODIFICADO, NO_ENCONTRADO }

    private final String nombre;
    private final String ruta;
    private final long tamanoBytes;
    private final long modificadoEn;

    public ReferenciaContexto(String nombre, String ruta, long tamanoBytes, long modificadoEn) {
        if (ruta == null || ruta.trim().isEmpty()) {
            throw new IllegalArgumentException("La ruta del PDF de contexto no puede estar vacía.");
        }
        this.ruta = ruta;
        this.nombre = nombre == null || nombre.trim().isEmpty() ? new File(ruta).getName() : nombre;
        this.tamanoBytes = Math.max(0, tamanoBytes);
        this.modificadoEn = modificadoEn;
    }

    /** Crea la referencia de un PDF que está en la sesión. */
    public static ReferenciaContexto desde(ArchivoContexto contexto) {
        File archivo = contexto.getArchivo().getAbsoluteFile();
        return new ReferenciaContexto(contexto.getNombre(), archivo.getPath(), contexto.getTamanoBytes(),
                archivo.lastModified());
    }

    /** Revisa el disco (rápido: no abre el archivo). */
    public Estado revisarEstado() {
        File archivo = getArchivo();
        if (!archivo.isFile()) {
            return Estado.NO_ENCONTRADO;
        }
        if (archivo.length() != tamanoBytes || (modificadoEn > 0 && archivo.lastModified() != modificadoEn)) {
            return Estado.MODIFICADO;
        }
        return Estado.DISPONIBLE;
    }

    public File getArchivo() {
        return new File(ruta);
    }

    public String getNombre() {
        return nombre;
    }

    public String getRuta() {
        return ruta;
    }

    public long getTamanoBytes() {
        return tamanoBytes;
    }

    public long getModificadoEn() {
        return modificadoEn;
    }
}
