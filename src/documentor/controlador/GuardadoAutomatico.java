package documentor.controlador;

import documentor.modelo.CuadernoEstudio;
import documentor.modelo.persistencia.AlmacenLocalJson;
import documentor.modelo.persistencia.ConvertidorCuaderno;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
 * paralelo: si llega un cambio mientras se escribe, se vuelve a guardar al terminar. Puede
 * haber varios cuadernos pendientes a la vez (p. ej. al cambiar rápido de cuaderno).</p>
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

    private final Map<String, CuadernoEstudio> pendientes = new LinkedHashMap<>();
    private volatile SwingWorker<List<CuadernoEstudio>, Void> tareaEnCurso;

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
        pendientes.put(cuaderno.getId(), cuaderno);
        temporizador.restart();
    }

    /**
     * Espera a que termine la escritura en curso (desde un hilo de fondo, nunca desde el EDT);
     * se usa antes de leer o borrar un cuaderno que se acaba de guardar.
     */
    void esperarGuardadoEnCurso() {
        SwingWorker<List<CuadernoEstudio>, Void> tarea = tareaEnCurso;
        if (tarea == null) {
            return;
        }
        try {
            tarea.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException e) {
            // el error ya se informó en done()
        }
    }

    /** Olvida el guardado pendiente de un cuaderno que se va a eliminar. */
    void descartar(String idCuaderno) {
        pendientes.remove(idCuaderno);
    }

    /** Guarda de inmediato todo lo pendiente (más el cuaderno indicado) y espera; se usa al cerrar. */
    void guardarAhora(CuadernoEstudio cuaderno) {
        temporizador.stop();
        if (cuaderno != null && !cuaderno.estaVacio()) {
            pendientes.put(cuaderno.getId(), cuaderno);
        }
        try {
            if (tareaEnCurso != null) {
                tareaEnCurso.get();
            }
            for (CuadernoEstudio c : new ArrayList<>(pendientes.values())) {
                almacen.guardar(ConvertidorCuaderno.copiar(c));
            }
            pendientes.clear();
        } catch (IOException | ExecutionException e) {
            alFallar.accept("No se pudo guardar el cuaderno: " + e.getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void iniciarGuardado() {
        if (pendientes.isEmpty()) {
            return;
        }
        if (tareaEnCurso != null && !tareaEnCurso.isDone()) {
            temporizador.restart();   // se reintenta cuando termine el guardado actual
            return;
        }
        final List<CuadernoEstudio> copias = new ArrayList<>();
        for (CuadernoEstudio cuaderno : pendientes.values()) {
            copias.add(ConvertidorCuaderno.copiar(cuaderno));
        }
        pendientes.clear();
        tareaEnCurso = new SwingWorker<List<CuadernoEstudio>, Void>() {
            @Override
            protected List<CuadernoEstudio> doInBackground() throws IOException {
                for (CuadernoEstudio copia : copias) {
                    almacen.guardar(copia);
                }
                return copias;
            }

            @Override
            protected void done() {
                try {
                    for (CuadernoEstudio guardado : get()) {
                        alGuardar.accept(guardado);
                    }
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
