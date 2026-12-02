package documentor.controlador;

import documentor.modelo.CuadernoEstudio;
import documentor.modelo.persistencia.AlmacenLocalJson;
import documentor.modelo.persistencia.ConvertidorCuaderno;
import java.io.IOException;
import java.util.concurrent.ExecutionException;
import java.util.function.Consumer;
import javax.swing.SwingWorker;
import javax.swing.Timer;

/**
 * Autoguardado de cuadernos (Sprint 5). Agrupa los cambios seguidos (p. ej. varias ediciones
 * rápidas) con una pausa corta y guarda en un {@link SwingWorker}, para no bloquear la interfaz.
 *
 * <p>La copia del cuaderno se toma en el EDT y se escribe en segundo plano; así la interfaz
 * puede seguir modificando el original sin carreras. Los guardados nunca se ejecutan en
 * paralelo: si llega un cambio mientras se escribe, se vuelve a guardar al terminar.</p>
 *
 * <p>Tarea DM-85 · área asignada: Brian Alexis Godínez Cruz (BG).</p>
 *
 * @author Ángel Ismael Rivera García
 */
final class GuardadoAutomatico {

    private static final int PAUSA_MS = 700;

    private final AlmacenLocalJson almacen;
    private final Timer temporizador;
    private final Consumer<CuadernoEstudio> alGuardar;
    private final Consumer<String> alFallar;

    private CuadernoEstudio pendiente;
    private SwingWorker<CuadernoEstudio, Void> tareaEnCurso;

    /**
     * @param alGuardar se llama en el EDT con la copia guardada (para refrescar listas y la nube)
     * @param alFallar  se llama en el EDT con el mensaje de error
     */
    GuardadoAutomatico(AlmacenLocalJson almacen, Consumer<CuadernoEstudio> alGuardar, Consumer<String> alFallar) {
        this.almacen = almacen;
        this.alGuardar = alGuardar;
        this.alFallar = alFallar;
        this.temporizador = new Timer(PAUSA_MS, e -> iniciarGuardado());
        this.temporizador.setRepeats(false);
    }

    /** Programa el guardado del cuaderno (se ignoran los cuadernos vacíos). Llamar en el EDT. */
    void programar(CuadernoEstudio cuaderno) {
        if (cuaderno == null || cuaderno.estaVacio()) {
            return;
        }
        pendiente = cuaderno;
        temporizador.restart();
    }

    /** Guarda de inmediato y espera (se usa al cerrar la ventana). */
    void guardarAhora(CuadernoEstudio cuaderno) {
        temporizador.stop();
        if (cuaderno == null || cuaderno.estaVacio()) {
            return;
        }
        try {
            if (tareaEnCurso != null) {
                tareaEnCurso.get();
            }
            almacen.guardar(ConvertidorCuaderno.copiar(cuaderno));
        } catch (IOException | ExecutionException e) {
            alFallar.accept("No se pudo guardar el cuaderno: " + e.getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void iniciarGuardado() {
        if (pendiente == null) {
            return;
        }
        if (tareaEnCurso != null && !tareaEnCurso.isDone()) {
            temporizador.restart();   // se reintenta cuando termine el guardado actual
            return;
        }
        final CuadernoEstudio copia = ConvertidorCuaderno.copiar(pendiente);
        pendiente = null;
        tareaEnCurso = new SwingWorker<CuadernoEstudio, Void>() {
            @Override
            protected CuadernoEstudio doInBackground() throws IOException {
                almacen.guardar(copia);
                return copia;
            }

            @Override
            protected void done() {
                try {
                    alGuardar.accept(get());
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    Throwable causa = ex.getCause() != null ? ex.getCause() : ex;
                    alFallar.accept("No se pudo guardar el cuaderno: " + causa.getMessage());
                }
            }
        };
        tareaEnCurso.execute();
    }
}
