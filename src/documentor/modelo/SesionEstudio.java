package documentor.modelo;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * Estado de la aplicación (memoria temporal): documento actual, material generado,
 * posición de navegación y respuestas del examen. No conoce nada de Swing.
 */
public class SesionEstudio {

    /** Pantalla lógica en la que se encuentra el usuario. */
    public enum Modo { VACIO, FLASHCARDS, EXAMEN, RESULTADO, MAPA_MENTAL, INFOGRAFIA }

    private Documento documento;
    private Modo modo = Modo.VACIO;

    private final List<Flashcard> listaFlashcards = new ArrayList<>();
    private int indiceFlashcard;
    private boolean respuestaVisible;

    private final List<PreguntaExamen> listaPreguntas = new ArrayList<>();
    private int indicePregunta;

    private final List<ArchivoContexto> listaContextos = new ArrayList<>();

    // Sprint 5 (DM-92): herramientas visuales
    private MapaMental mapaMental;
    private Infografia infografia;

    // Sprint 5: cuaderno activo (parte persistente) y PDF de contexto que ya no están en disco
    private CuadernoEstudio cuaderno;
    private final List<ReferenciaContexto> listaContextosFaltantes = new ArrayList<>();

    // ------------------------------------------------------------------ Cuaderno (Sprint 5)

    /** Cuaderno al que se guarda lo que ocurre en la sesión, o {@code null} si aún no hay uno. */
    public CuadernoEstudio getCuaderno() {
        return cuaderno;
    }

    /**
     * Abre un cuaderno: carga su documento, su material y sus PDF de contexto.
     * @param disponibles PDF de contexto que se pudieron volver a abrir
     * @param faltantes   referencias cuyo archivo ya no está (o cambió) en disco
     */
    public void abrirCuaderno(CuadernoEstudio nuevo, List<ArchivoContexto> disponibles,
                              List<ReferenciaContexto> faltantes) {
        if (nuevo == null) {
            throw new IllegalArgumentException("El cuaderno no puede ser nulo.");
        }
        this.cuaderno = nuevo;
        this.documento = nuevo.getDocumento();
        listaFlashcards.clear();
        listaFlashcards.addAll(nuevo.getFlashcards());
        listaPreguntas.clear();
        listaPreguntas.addAll(nuevo.getPreguntas());
        listaContextos.clear();
        if (disponibles != null) {
            listaContextos.addAll(disponibles);
        }
        listaContextosFaltantes.clear();
        if (faltantes != null) {
            listaContextosFaltantes.addAll(faltantes);
        }
        mapaMental = leerSinFallar(nuevo.getMapaMental(), true);
        infografia = leerSinFallar(nuevo.getInfografia(), false);
        indiceFlashcard = 0;
        indicePregunta = 0;
        respuestaVisible = false;
        modo = !listaFlashcards.isEmpty() ? Modo.FLASHCARDS : !listaPreguntas.isEmpty() ? Modo.EXAMEN
                : mapaMental != null ? Modo.MAPA_MENTAL : infografia != null ? Modo.INFOGRAFIA : Modo.VACIO;
    }

    /** Un mapa o infografía guardado con otro formato no debe impedir abrir el cuaderno. */
    @SuppressWarnings("unchecked")
    private static <T> T leerSinFallar(Map<String, Object> json, boolean esMapa) {
        if (json == null) {
            return null;
        }
        try {
            return (T) (esMapa ? MapaMental.desdeJson(json) : Infografia.desdeJson(json));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** Copia al cuaderno el estado actual de la sesión (antes de guardarlo). */
    public void volcarEnCuaderno() {
        if (cuaderno == null) {
            return;
        }
        cuaderno.setDocumento(documento);
        cuaderno.reemplazarFlashcards(listaFlashcards);
        cuaderno.reemplazarPreguntas(listaPreguntas);
        cuaderno.setMapaMental(mapaMental == null ? null : mapaMental.aJson());
        cuaderno.setInfografia(infografia == null ? null : infografia.aJson());
        cuaderno.reemplazarContextos(listaContextos);
        for (ReferenciaContexto faltante : listaContextosFaltantes) {
            cuaderno.agregarContexto(faltante);
        }
    }

    public List<ReferenciaContexto> getContextosFaltantes() {
        return Collections.unmodifiableList(listaContextosFaltantes);
    }

    public void quitarContextoFaltante(int indice) {
        if (indice >= 0 && indice < listaContextosFaltantes.size()) {
            listaContextosFaltantes.remove(indice);
        }
    }

    // ------------------------------------------------------------------ Documento

    /** Carga un nuevo documento y descarta el material del documento anterior. */
    public void cargarDocumento(Documento documento) {
        this.documento = documento;
        listaFlashcards.clear();
        listaPreguntas.clear();
        mapaMental = null;
        infografia = null;
        indiceFlashcard = 0;
        indicePregunta = 0;
        respuestaVisible = false;
        modo = Modo.VACIO;
    }

    public Documento getDocumento() {
        return documento;
    }

    /**
     * Reemplaza el texto del documento conservando el material ya generado (edición en Fuentes).
     * Si el cuaderno no tenía documento, se crea uno de notas.
     */
    public void actualizarTextoDocumento(String texto) {
        String nuevoTexto = texto == null ? "" : texto;
        if (documento == null) {
            documento = new Documento("Notas del cuaderno", nuevoTexto, null);
        } else {
            documento = new Documento(documento.getNombreArchivo(), nuevoTexto, documento.getArchivoOrigen());
        }
    }

    public boolean tieneDocumento() {
        return documento != null && documento.tieneContenido();
    }

    public Modo getModo() {
        return modo;
    }

    // ------------------------------------------------------------------ Flashcards

    public void cargarFlashcards(List<Flashcard> nuevas) {
        listaFlashcards.clear();
        listaFlashcards.addAll(nuevas);
        indiceFlashcard = 0;
        respuestaVisible = false;
        modo = listaFlashcards.isEmpty() ? Modo.VACIO : Modo.FLASHCARDS;
    }

    public List<Flashcard> getListaFlashcards() {
        return Collections.unmodifiableList(listaFlashcards);
    }

    public Flashcard getFlashcardActual() {
        return listaFlashcards.isEmpty() ? null : listaFlashcards.get(indiceFlashcard);
    }

    public int getIndiceFlashcard() {
        return indiceFlashcard;
    }

    public int getTotalFlashcards() {
        return listaFlashcards.size();
    }

    public boolean isRespuestaVisible() {
        return respuestaVisible;
    }

    public void voltearFlashcard() {
        if (!listaFlashcards.isEmpty()) {
            respuestaVisible = !respuestaVisible;
        }
    }

    public boolean siguienteFlashcard() {
        if (indiceFlashcard < listaFlashcards.size() - 1) {
            indiceFlashcard++;
            respuestaVisible = false;
            return true;
        }
        return false;
    }

    public boolean anteriorFlashcard() {
        if (indiceFlashcard > 0) {
            indiceFlashcard--;
            respuestaVisible = false;
            return true;
        }
        return false;
    }

    public void editarFlashcardActual(String pregunta, String respuesta) {
        Flashcard actual = getFlashcardActual();
        if (actual == null) {
            return;
        }
        actual.setPregunta(pregunta);
        actual.setRespuesta(respuesta);
    }

    public void eliminarFlashcardActual() {
        if (listaFlashcards.isEmpty()) {
            return;
        }
        listaFlashcards.remove(indiceFlashcard);
        indiceFlashcard = Math.min(indiceFlashcard, Math.max(0, listaFlashcards.size() - 1));
        respuestaVisible = false;
        if (listaFlashcards.isEmpty()) {
            modo = Modo.VACIO;
        }
    }

    // ------------------------------------------------------------------ Examen

    public void cargarExamen(List<PreguntaExamen> nuevas) {
        listaPreguntas.clear();
        listaPreguntas.addAll(nuevas);
        indicePregunta = 0;
        modo = listaPreguntas.isEmpty() ? Modo.VACIO : Modo.EXAMEN;
    }

    public List<PreguntaExamen> getListaPreguntas() {
        return Collections.unmodifiableList(listaPreguntas);
    }

    public PreguntaExamen getPreguntaActual() {
        return listaPreguntas.isEmpty() ? null : listaPreguntas.get(indicePregunta);
    }

    public int getIndicePregunta() {
        return indicePregunta;
    }

    public int getTotalPreguntas() {
        return listaPreguntas.size();
    }

    public boolean esUltimaPregunta() {
        return indicePregunta >= listaPreguntas.size() - 1;
    }

    public boolean responderPreguntaActual(int indiceOpcion) {
        PreguntaExamen actual = getPreguntaActual();
        if (actual == null) {
            throw new IllegalStateException("No hay pregunta activa.");
        }
        return actual.responder(indiceOpcion);
    }

    /** Avanza a la siguiente pregunta; al pasar la última cambia el modo a RESULTADO. */
    public void avanzarPregunta() {
        if (listaPreguntas.isEmpty()) {
            return;
        }
        if (esUltimaPregunta()) {
            modo = Modo.RESULTADO;
        } else {
            indicePregunta++;
        }
    }

    public void editarPreguntaActual(String enunciado, List<String> opciones, int indiceCorrecto) {
        PreguntaExamen actual = getPreguntaActual();
        if (actual != null) {
            actual.actualizar(enunciado, opciones, indiceCorrecto);
        }
    }

    public void eliminarPreguntaActual() {
        if (listaPreguntas.isEmpty()) {
            return;
        }
        listaPreguntas.remove(indicePregunta);
        indicePregunta = Math.min(indicePregunta, Math.max(0, listaPreguntas.size() - 1));
        if (listaPreguntas.isEmpty()) {
            modo = Modo.VACIO;
        }
    }

    public void reiniciarExamen() {
        for (PreguntaExamen pregunta : listaPreguntas) {
            pregunta.reiniciarRespuesta();
        }
        indicePregunta = 0;
        modo = listaPreguntas.isEmpty() ? Modo.VACIO : Modo.EXAMEN;
    }

    public int contarAciertos() {
        int aciertos = 0;
        for (PreguntaExamen pregunta : listaPreguntas) {
            if (pregunta.esCorrecta()) {
                aciertos++;
            }
        }
        return aciertos;
    }

    public int contarSinResponder() {
        int sinResponder = 0;
        for (PreguntaExamen pregunta : listaPreguntas) {
            if (!pregunta.isConfirmada()) {
                sinResponder++;
            }
        }
        return sinResponder;
    }

    // ------------------------------------------------------------------ PDF de contexto (HU-18)

    /**
     * Agrega un PDF de contexto. Se conserva aunque se abra otro documento o se regenere material.
     * @throws IllegalArgumentException si se repite o se exceden los límites
     */
    public void agregarContexto(ArchivoContexto contexto) {
        if (listaContextos.size() >= ArchivoContexto.MAXIMO_ARCHIVOS) {
            throw new IllegalArgumentException("Solo se permiten " + ArchivoContexto.MAXIMO_ARCHIVOS
                    + " PDF de contexto. Quita alguno para agregar otro.");
        }
        for (ArchivoContexto existente : listaContextos) {
            if (existente.getArchivo().getAbsoluteFile().equals(contexto.getArchivo().getAbsoluteFile())) {
                throw new IllegalArgumentException("«" + contexto.getNombre() + "» ya está en el contexto.");
            }
        }
        long total = contexto.getTamanoBytes();
        for (ArchivoContexto existente : listaContextos) {
            total += existente.getTamanoBytes();
        }
        if (total > ArchivoContexto.MAXIMO_BYTES_TOTAL) {
            throw new IllegalArgumentException("Con «" + contexto.getNombre() + "» el contexto sumaría "
                    + ArchivoContexto.formatearTamano(total) + "; el máximo total es "
                    + ArchivoContexto.formatearTamano(ArchivoContexto.MAXIMO_BYTES_TOTAL) + ".");
        }
        listaContextos.add(contexto);
    }

    public void quitarContexto(int indice) {
        if (indice >= 0 && indice < listaContextos.size()) {
            listaContextos.remove(indice);
        }
    }

    public List<ArchivoContexto> getContextos() {
        return Collections.unmodifiableList(listaContextos);
    }

    public boolean tieneContextos() {
        return !listaContextos.isEmpty();
    }

    /** Hay algo de qué generar: un documento con texto o al menos un PDF de contexto. */
    public boolean tieneFuenteDeGeneracion() {
        return tieneDocumento() || tieneContextos();
    }

    // ------------------------------------------------------------------ Mapa mental e infografía (Sprint 5)

    public void cargarMapaMental(MapaMental nuevo) {
        mapaMental = nuevo;
        modo = nuevo == null ? Modo.VACIO : Modo.MAPA_MENTAL;
    }

    public MapaMental getMapaMental() {
        return mapaMental;
    }

    public void cargarInfografia(Infografia nueva) {
        infografia = nueva;
        modo = nueva == null ? Modo.VACIO : Modo.INFOGRAFIA;
    }

    public Infografia getInfografia() {
        return infografia;
    }

    /** Cambia de herramienta sin regenerar (pestañas de la vista); el Controlador decide el modo. */
    public void cambiarModo(Modo nuevo) {
        modo = nuevo == null ? Modo.VACIO : nuevo;
    }

    // ------------------------------------------------------------------ Exportación

    /** Material que corresponde exportar según la pantalla activa, o null si no hay. */
    public TipoMaterial getMaterialExportable() {
        if (modo == Modo.FLASHCARDS && !listaFlashcards.isEmpty()) {
            return TipoMaterial.FLASHCARDS;
        }
        if ((modo == Modo.EXAMEN || modo == Modo.RESULTADO) && !listaPreguntas.isEmpty()) {
            return TipoMaterial.EXAMEN;
        }
        if (modo == Modo.MAPA_MENTAL && mapaMental != null) {
            return TipoMaterial.MAPA_MENTAL;
        }
        if (modo == Modo.INFOGRAFIA && infografia != null) {
            return TipoMaterial.INFOGRAFIA;
        }
        return null;
    }
}
