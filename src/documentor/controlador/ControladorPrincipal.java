package documentor.controlador;

import documentor.modelo.ArchivoContexto;
import documentor.modelo.CuadernoEstudio;
import documentor.modelo.Documento;
import documentor.modelo.ExportadorMaterial;
import documentor.modelo.Flashcard;
import documentor.modelo.LectorDocumentos;
import documentor.modelo.LimitesGeneracion;
import documentor.modelo.PreferenciasUsuario;
import documentor.modelo.PreguntaExamen;
import documentor.modelo.ReferenciaContexto;
import documentor.modelo.SesionEstudio;
import documentor.modelo.TipoMaterial;
import documentor.modelo.nube.ClienteSupabase;
import documentor.modelo.nube.ConfiguracionNube;
import documentor.modelo.nube.EstadoSincronizacion;
import documentor.modelo.nube.SincronizadorNube;
import documentor.modelo.persistencia.AlmacenLocalJson;
import documentor.modelo.persistencia.AlmacenPreferencias;
import documentor.modelo.persistencia.ResumenCuaderno;
import documentor.modelo.ia.ClienteOpenRouter;
import documentor.modelo.ia.ConfiguracionIA;
import documentor.modelo.ia.ExcepcionIA;
import documentor.modelo.ia.AgenteEstudio;
import documentor.vista.DocumentView;
import documentor.vista.ExamenView;
import documentor.vista.FlashcardView;
import documentor.vista.GestorTema;
import documentor.vista.HeaderView;
import documentor.vista.InteractiveView;
import documentor.vista.PanelConfiguracion;
import documentor.vista.PanelConfiguracion.TipoMensaje;
import documentor.vista.VentanaPrincipal;
import java.awt.event.ActionEvent;
import java.awt.event.ItemEvent;
import java.awt.event.KeyEvent;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.event.WindowAdapter;
import java.awt.event.WindowEvent;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import javax.swing.AbstractAction;
import javax.swing.Action;
import javax.swing.JComponent;
import javax.swing.JFrame;
import javax.swing.JRadioButton;
import javax.swing.KeyStroke;
import javax.swing.SwingWorker;
import javax.swing.Timer;

/**
 * Controlador: registra los listeners de la Vista, traduce las acciones del
 * usuario en operaciones del Modelo y decide qué tarjeta del CardLayout mostrar.
 * Todas las tareas lentas (lectura de archivos, generación, consultas a OpenRouter)
 * corren en SwingWorker.
 */
public class ControladorPrincipal {

    private static final int TAMANO_FUENTE_MINIMO = 10;
    private static final int TAMANO_FUENTE_MAXIMO = 40;
    private static final int PASO_ZOOM = 2;
    private static final long PAUSA_POR_PASO_MS = 450;
    private static final String URL_CLAVES = "https://openrouter.ai/keys";
    private static final String TITULO_CUADERNO_NUEVO = "Cuaderno sin título";
    private static final String[] PASOS_GENERACION = {
        "Analizando la estructura del texto...",
        "Identificando conceptos clave...",
        "Redactando preguntas...",
        "Revisando respuestas y distractores..."
    };

    private final VentanaPrincipal vista;
    private final SesionEstudio sesion;
    private final LectorDocumentos lector;
    private final ExportadorMaterial exportador;

    private final HeaderView headerView;
    private final DocumentView documentView;
    private final InteractiveView interactiveView;
    private final FlashcardView flashcardView;
    private final ExamenView examenView;
    private final PanelConfiguracion panelConfiguracion;

    private ConfiguracionIA configuracion;
    private AgenteEstudio agente;
    private String ultimoMotor;   // motor que respondió la última generación
    private SwingWorker<?, ?> tareaActual;

    // Sprint 5: persistencia local de cuadernos y preferencias
    private final File carpetaDatos;
    private final AlmacenLocalJson almacen;
    private final GuardadoAutomatico guardado;
    private final AlmacenPreferencias almacenPreferencias;
    private final PreferenciasUsuario preferencias;

    // Sprint 5 (DM-86): respaldo silencioso en Supabase
    private static final int PAUSA_NUBE_MS = 4000;
    private static final int REINTENTO_NUBE_MS = 5 * 60 * 1000;
    private SincronizadorNube sincronizador;
    private SwingWorker<SincronizadorNube.Resultado, Void> tareaNube;
    private boolean nubePendiente;
    private final Timer temporizadorNube;
    private final Timer temporizadorReintentoNube;

    /**
     * @param carpetaDatos carpeta de datos del usuario ({@code ~/.documentor}): cuadernos,
     *                     preferencias y estado de la sincronización
     */
    public ControladorPrincipal(VentanaPrincipal vista, SesionEstudio sesion, ConfiguracionIA configuracion,
                                LectorDocumentos lector, ExportadorMaterial exportador, File carpetaDatos) {
        this.vista = vista;
        this.sesion = sesion;
        this.configuracion = configuracion;
        this.agente = AgenteEstudio.crear(configuracion);
        this.lector = lector;
        this.exportador = exportador;
        this.carpetaDatos = carpetaDatos;
        this.almacen = new AlmacenLocalJson(new File(carpetaDatos, "cuadernos"));
        this.guardado = new GuardadoAutomatico(almacen, this::alGuardarCuaderno, this::alFallarGuardado);
        this.almacenPreferencias = new AlmacenPreferencias(new File(carpetaDatos, "preferencias.json"));
        this.preferencias = almacenPreferencias.cargar();
        this.temporizadorNube = new Timer(PAUSA_NUBE_MS, e -> sincronizarNube());
        this.temporizadorNube.setRepeats(false);
        this.temporizadorReintentoNube = new Timer(REINTENTO_NUBE_MS, e -> sincronizarNube());
        crearSincronizador();
        this.headerView = vista.getHeaderView();
        this.documentView = vista.getDocumentView();
        this.interactiveView = vista.getInteractiveView();
        this.flashcardView = interactiveView.getFlashcardView();
        this.examenView = interactiveView.getExamenView();
        this.panelConfiguracion = vista.getPanelConfiguracion();
    }

    public void iniciar() {
        registrarEventos();
        registrarAtajosTeclado();
        registrarCierre();
        documentView.actualizarZoom(documentView.getTamanoFuente(), true, true);
        if (preferencias.isTemaOscuro() != GestorTema.esOscuro()) {
            GestorTema.alternar();
            vista.aplicarTema();
        }
        sesion.abrirCuaderno(CuadernoEstudio.crearNuevo(TITULO_CUADERNO_NUEVO), null, null);
        actualizarEstadoIA();
        mostrarVistaSegunModo();
        vista.setVisible(true);
        abrirCuadernoMasReciente();
        actualizarEstadoNube(null);
        if (sincronizador.estaActiva()) {
            temporizadorNube.setInitialDelay(1500);
            temporizadorNube.restart();
            temporizadorNube.setInitialDelay(PAUSA_NUBE_MS);
            temporizadorReintentoNube.start();
        }
        if (!configuracion.getModelosDescartados().isEmpty()) {
            vista.mostrarAdvertencia("Modelos ignorados",
                    "Estos modelos no son gratuitos y se ignoraron:\n"
                            + String.join("\n", configuracion.getModelosDescartados())
                            + "\n\nSolo se permiten modelos terminados en \":free\" o \"openrouter/free\".");
        }
    }

    // ================================================================== Registro de eventos

    private void registrarEventos() {
        // Barra superior
        headerView.getBtnAbrirDocumento().addActionListener(e -> abrirDocumento());
        headerView.getBtnExportar().addActionListener(e -> exportarMaterial());
        headerView.getBtnAmpliarResultados().addActionListener(e -> vista.alternarAmpliacionResultados());
        headerView.getBtnConfiguracion().addActionListener(e -> {
            actualizarEstadoIA();
            vista.alternarConfiguracion();
        });

        // Menú lateral de configuración
        panelConfiguracion.getBtnModoTema().addActionListener(e -> alternarTema());
        panelConfiguracion.getBtnGuardarClave().addActionListener(e -> guardarClave());
        panelConfiguracion.getTxtApiKey().addActionListener(e -> guardarClave());   // Enter
        panelConfiguracion.getBtnVerificarClave().addActionListener(e -> verificarClave());
        panelConfiguracion.getBtnEliminarClave().addActionListener(e -> eliminarClave());
        panelConfiguracion.getBtnSincronizarNube().addActionListener(e -> sincronizarNube());
        panelConfiguracion.getBtnObtenerClave().addActionListener(e -> {
            if (!vista.abrirEnNavegador(URL_CLAVES)) {
                vista.mostrarInformacion("Obtener API key", "Abre esta página en tu navegador:\n" + URL_CLAVES);
            }
        });

        // Panel izquierdo
        documentView.getBtnGenerarFlashcards().addActionListener(
                e -> generarMaterial(documentView.getTextoCompleto(), TipoMaterial.FLASHCARDS));
        documentView.getBtnGenerarExamen().addActionListener(
                e -> generarMaterial(documentView.getTextoCompleto(), TipoMaterial.EXAMEN));
        documentView.getBtnGenerarSeleccion().addActionListener(e -> documentView.mostrarMenuSeleccion());
        documentView.getMniFlashcardsSeleccion().addActionListener(e -> generarDesdeSeleccion(TipoMaterial.FLASHCARDS));
        documentView.getMniExamenSeleccion().addActionListener(e -> generarDesdeSeleccion(TipoMaterial.EXAMEN));
        documentView.getBtnZoomIn().addActionListener(e -> cambiarZoom(PASO_ZOOM));
        documentView.getBtnZoomOut().addActionListener(e -> cambiarZoom(-PASO_ZOOM));
        documentView.getTxtContenidoPDF().addCaretListener(e -> actualizarEstadoControles());
        documentView.getBtnAgregarContexto().addActionListener(e -> agregarContextos());
        documentView.setAccionQuitarContexto(this::quitarContexto);

        // Flashcards
        flashcardView.getBtnVoltear().addActionListener(e -> voltearTarjeta());
        flashcardView.getBtnAnterior().addActionListener(e -> navegarFlashcard(false));
        flashcardView.getBtnSiguiente().addActionListener(e -> navegarFlashcard(true));
        flashcardView.getBtnEditarTarjeta().addActionListener(e -> editarFlashcard());
        flashcardView.getBtnGuardarEdicion().addActionListener(e -> guardarEdicionFlashcard());
        flashcardView.getBtnEliminarTarjeta().addActionListener(e -> eliminarFlashcard());
        alDobleClic(flashcardView.getComponenteContenido(), this::editarFlashcard);

        // Examen
        List<JRadioButton> radios = examenView.getRdbOpciones();
        for (int i = 0; i < radios.size(); i++) {
            final int indice = i;
            radios.get(i).addItemListener(e -> {
                PreguntaExamen actual = sesion.getPreguntaActual();
                if (e.getStateChange() == ItemEvent.SELECTED && actual != null && !actual.isConfirmada()) {
                    examenView.marcarSeleccion(indice);
                }
            });
        }
        examenView.getBtnConfirmar().addActionListener(e -> confirmarRespuesta());
        examenView.getBtnSiguiente().addActionListener(e -> siguientePregunta());
        examenView.getBtnEditarPregunta().addActionListener(e -> editarPregunta());
        examenView.getBtnGuardarPregunta().addActionListener(e -> guardarEdicionPregunta());
        examenView.getBtnEliminarPregunta().addActionListener(e -> eliminarPregunta());
        alDobleClic(examenView.getComponenteEnunciado(), this::editarPregunta);
        interactiveView.getBtnRepetirExamen().addActionListener(e -> repetirExamen());
    }

    private static void alDobleClic(JComponent componente, Runnable accion) {
        componente.addMouseListener(new MouseAdapter() {
            @Override
            public void mouseClicked(MouseEvent e) {
                if (e.getClickCount() == 2) {
                    accion.run();
                }
            }
        });
    }

    /** KeyBindings: Espacio voltea, flechas izquierda/derecha navegan entre flashcards. */
    private void registrarAtajosTeclado() {
        flashcardView.registrarAtajo("voltearTarjeta", KeyStroke.getKeyStroke(KeyEvent.VK_SPACE, 0),
                crearAccion(this::voltearTarjeta));
        flashcardView.registrarAtajo("tarjetaAnterior", KeyStroke.getKeyStroke(KeyEvent.VK_LEFT, 0),
                crearAccion(() -> navegarFlashcard(false)));
        flashcardView.registrarAtajo("tarjetaSiguiente", KeyStroke.getKeyStroke(KeyEvent.VK_RIGHT, 0),
                crearAccion(() -> navegarFlashcard(true)));
    }

    private Action crearAccion(Runnable accion) {
        return new AbstractAction() {
            private static final long serialVersionUID = 1L;

            @Override
            public void actionPerformed(ActionEvent e) {
                // Sin atajos mientras se edita texto o está abierto el menú de configuración
                if (sesion.getModo() == SesionEstudio.Modo.FLASHCARDS && !estaGenerando()
                        && !flashcardView.estaEditando() && !vista.isConfiguracionAbierta()) {
                    accion.run();
                }
            }
        };
    }

    // ================================================================== Documento

    private void abrirDocumento() {
        if (estaGenerando()) {
            return;
        }
        File archivo = vista.seleccionarDocumento();
        if (archivo == null) {
            return;
        }
        interactiveView.mostrarCarga("Leyendo documento...", archivo.getName());
        SwingWorker<Documento, Void> tarea = new SwingWorker<Documento, Void>() {
            @Override
            protected Documento doInBackground() throws Exception {
                return lector.leer(archivo);
            }

            @Override
            protected void done() {
                tareaActual = null;
                try {
                    Documento documento = get();
                    cargarDocumentoEnCuaderno(documento);
                    documentView.mostrarDocumento(documento.getNombreArchivo(), documento.getContenido());
                    refrescarContextos();
                    registrarCambio();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarError("No se pudo abrir el documento", mensajeDe(ex));
                }
                mostrarVistaSegunModo();
            }
        };
        iniciarTarea(tarea);
    }

    /**
     * Un documento nuevo va al cuaderno activo si este todavía no tiene documento ni material
     * (p. ej. recién creado o solo con PDF de contexto); si no, se crea un cuaderno nuevo.
     */
    private void cargarDocumentoEnCuaderno(Documento documento) {
        CuadernoEstudio actual = sesion.getCuaderno();
        boolean reutilizar = actual != null && actual.getNombreDocumento() == null
                && sesion.getTotalFlashcards() == 0 && sesion.getTotalPreguntas() == 0;
        if (!reutilizar) {
            sesion.abrirCuaderno(CuadernoEstudio.crearNuevo(documento.getNombreBase()), null, null);
        } else if (TITULO_CUADERNO_NUEVO.equals(actual.getTitulo())) {
            actual.setTitulo(documento.getNombreBase());
        }
        sesion.cargarDocumento(documento);
    }

    // ================================================================== Cuadernos (Sprint 5)

    /** Copia el estado de la sesión al cuaderno y programa su guardado en segundo plano. */
    private void registrarCambio() {
        sesion.volcarEnCuaderno();
        guardado.programar(sesion.getCuaderno());
    }

    /** Se llama en el EDT cuando el autoguardado terminó. */
    private void alGuardarCuaderno(CuadernoEstudio guardadoEnDisco) {
        programarSincronizacion();
    }

    private void alFallarGuardado(String mensaje) {
        vista.mostrarAdvertencia("No se guardó el cuaderno", mensaje);
    }

    /** Al iniciar, abre el último cuaderno usado (si el usuario no empezó ya otro). */
    private void abrirCuadernoMasReciente() {
        new SwingWorker<CuadernoEstudio, Void>() {
            @Override
            protected CuadernoEstudio doInBackground() throws IOException {
                List<ResumenCuaderno> lista = almacen.listar();
                return lista.isEmpty() ? null : almacen.cargar(lista.get(0).getId());
            }

            @Override
            protected void done() {
                try {
                    CuadernoEstudio reciente = get();
                    CuadernoEstudio actual = sesion.getCuaderno();
                    if (reciente != null && !estaGenerando() && (actual == null || actual.estaVacio())) {
                        abrirCuaderno(reciente);
                    }
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarAdvertencia("No se pudo abrir el último cuaderno", mensajeDe(ex));
                }
            }
        }.execute();
    }

    /**
     * Abre un cuaderno: vuelve a preparar sus PDF de contexto en segundo plano (extraer texto
     * puede tardar) y marca como faltantes los que ya no están en su ruta original.
     */
    private void abrirCuaderno(CuadernoEstudio cuaderno) {
        interactiveView.mostrarCarga("Abriendo cuaderno...", cuaderno.getTitulo());
        SwingWorker<Object[], Void> tarea = new SwingWorker<Object[], Void>() {
            @Override
            protected Object[] doInBackground() {
                List<ArchivoContexto> disponibles = new ArrayList<>();
                List<ReferenciaContexto> faltantes = new ArrayList<>();
                for (ReferenciaContexto referencia : cuaderno.getContextos()) {
                    if (referencia.revisarEstado() == ReferenciaContexto.Estado.NO_ENCONTRADO) {
                        faltantes.add(referencia);
                        continue;
                    }
                    try {
                        disponibles.add(ArchivoContexto.crear(referencia.getArchivo(), lector));
                    } catch (IOException e) {
                        faltantes.add(referencia);
                    }
                }
                return new Object[]{disponibles, faltantes};
            }

            @Override
            @SuppressWarnings("unchecked")
            protected void done() {
                tareaActual = null;
                try {
                    Object[] r = get();
                    sesion.abrirCuaderno(cuaderno, (List<ArchivoContexto>) r[0], (List<ReferenciaContexto>) r[1]);
                    Documento documento = sesion.getDocumento();
                    if (documento != null) {
                        documentView.mostrarDocumento(documento.getNombreArchivo(), documento.getContenido());
                    } else {
                        documentView.mostrarSinDocumento();
                    }
                    refrescarContextos();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarError("No se pudo abrir el cuaderno", mensajeDe(ex));
                }
                mostrarVistaSegunModo();
            }
        };
        iniciarTarea(tarea);
    }

    /** Al cerrar la ventana se guarda el cuaderno activo antes de salir. */
    private void registrarCierre() {
        vista.setDefaultCloseOperation(JFrame.DO_NOTHING_ON_CLOSE);
        vista.addWindowListener(new WindowAdapter() {
            @Override
            public void windowClosing(WindowEvent e) {
                sesion.volcarEnCuaderno();
                guardado.guardarAhora(sesion.getCuaderno());
                vista.dispose();
                System.exit(0);
            }
        });
    }

    // ================================================================== Nube: Supabase (DM-86)

    /** Lee las credenciales de Supabase y, si es la primera vez, guarda el device_id generado. */
    private void crearSincronizador() {
        ConfiguracionNube nube = ConfiguracionNube.desde(configuracion);
        sincronizador = new SincronizadorNube(nube, new ClienteSupabase(nube),
                new EstadoSincronizacion(new File(carpetaDatos, "sincronizacion.json")));
        if (nube.estaConfigurada() && nube.isIdGenerado()) {
            final ConfiguracionIA actual = configuracion;
            new SwingWorker<File, Void>() {
                @Override
                protected File doInBackground() throws IOException {
                    return ConfiguracionIA.guardarPropiedad(ControladorPrincipal.class, actual,
                            ConfiguracionNube.PROPIEDAD_DISPOSITIVO, nube.getIdDispositivo());
                }

                @Override
                protected void done() {
                    try {
                        get();
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                    } catch (ExecutionException ex) {
                        // sin permisos de escritura: se sigue usando el id en memoria durante esta sesión
                    }
                }
            }.execute();
        }
    }

    /** Agrupa varios guardados seguidos en una sola sincronización. */
    private void programarSincronizacion() {
        if (sincronizador.estaActiva()) {
            temporizadorNube.restart();
        }
    }

    /** Sincroniza en segundo plano; nunca dos a la vez y nunca bloquea la interfaz. */
    private void sincronizarNube() {
        if (!sincronizador.estaActiva()) {
            actualizarEstadoNube(null);
            return;
        }
        if (tareaNube != null && !tareaNube.isDone()) {
            nubePendiente = true;
            return;
        }
        nubePendiente = false;
        final SincronizadorNube motor = sincronizador;
        final PreferenciasUsuario copia = copiarPreferencias();
        mostrarEstadoNube(SincronizadorNube.Estado.SINCRONIZANDO, "Sincronizando con Supabase...");
        tareaNube = new SwingWorker<SincronizadorNube.Resultado, Void>() {
            @Override
            protected SincronizadorNube.Resultado doInBackground() {
                return motor.sincronizar(almacen, copia);
            }

            @Override
            protected void done() {
                try {
                    alTerminarSincronizacion(get());
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    mostrarEstadoNube(SincronizadorNube.Estado.ERROR, mensajeDe(ex));
                }
                if (nubePendiente) {
                    programarSincronizacion();
                }
            }
        };
        tareaNube.execute();
    }

    /** Punto de extensión: el panel de cuadernos (DM-88) se refresca si se restauró algo. */
    private void alTerminarSincronizacion(SincronizadorNube.Resultado resultado) {
        actualizarEstadoNube(resultado);
    }

    private PreferenciasUsuario copiarPreferencias() {
        PreferenciasUsuario copia = new PreferenciasUsuario();
        copia.setTema(preferencias.getTema());
        copia.setEscalaFuente(preferencias.getEscalaFuente());
        copia.setDensidad(preferencias.getDensidad());
        copia.setModeloPreferido(preferencias.getModeloPreferido());
        copia.setActualizadoEn(preferencias.getActualizadoEn());
        return copia;
    }

    /** @param resultado {@code null} para mostrar solo si la nube está activa o desactivada */
    private void actualizarEstadoNube(SincronizadorNube.Resultado resultado) {
        if (!sincronizador.estaActiva()) {
            mostrarEstadoNube(SincronizadorNube.Estado.DESACTIVADA, "Modo 100 % local: agrega supabase.url y "
                    + "supabase.anon.key en documentor.properties para respaldar tus cuadernos.");
            return;
        }
        if (resultado == null) {
            mostrarEstadoNube(SincronizadorNube.Estado.SINCRONIZANDO, "Conectado a "
                    + sincronizador.getConfiguracion().getServidor() + ". Esperando la primera sincronización.");
            return;
        }
        String hora = new java.text.SimpleDateFormat("HH:mm").format(new java.util.Date(resultado.fecha));
        switch (resultado.estado) {
            case AL_DIA:
                mostrarEstadoNube(resultado.estado, "Sincronizado a las " + hora + ". " + resultado.mensaje);
                break;
            case SIN_CONEXION:
                mostrarEstadoNube(resultado.estado, "Sin conexión con Supabase (" + hora
                        + "). Tus cuadernos siguen guardados localmente; se reintentará solo.");
                break;
            default:
                mostrarEstadoNube(resultado.estado, resultado.mensaje);
        }
    }

    private void mostrarEstadoNube(SincronizadorNube.Estado estado, String texto) {
        TipoMensaje tipo = estado == SincronizadorNube.Estado.AL_DIA ? TipoMensaje.EXITO
                : estado == SincronizadorNube.Estado.ERROR || estado == SincronizadorNube.Estado.SIN_CONEXION
                ? TipoMensaje.ERROR : TipoMensaje.INFORMACION;
        panelConfiguracion.mostrarEstadoNube(texto, tipo, sincronizador.estaActiva());
    }

    /** Guarda las preferencias en segundo plano y las sube a la nube. */
    private void guardarPreferencias() {
        preferencias.marcarActualizado();
        final PreferenciasUsuario copia = copiarPreferencias();
        new SwingWorker<Void, Void>() {
            @Override
            protected Void doInBackground() throws IOException {
                almacenPreferencias.guardar(copia);
                return null;
            }

            @Override
            protected void done() {
                try {
                    get();
                    programarSincronizacion();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    // sin permisos de escritura: las preferencias valen solo en esta sesión
                }
            }
        }.execute();
    }

    // ================================================================== PDF de contexto (HU-18)

    /** Valida y prepara los PDF en segundo plano (extraer texto puede tardar) y los agrega a la sesión. */
    private void agregarContextos() {
        List<File> archivos = vista.seleccionarPdfsContexto();
        if (archivos.isEmpty()) {
            return;
        }
        documentView.habilitarAgregarContexto(false, sesion.getContextos().size());
        new SwingWorker<List<Object>, Void>() {
            @Override
            protected List<Object> doInBackground() {
                List<Object> resultados = new ArrayList<>();   // ArchivoContexto o String (error)
                for (File archivo : archivos) {
                    try {
                        resultados.add(ArchivoContexto.crear(archivo, lector));
                    } catch (IOException e) {
                        resultados.add(e.getMessage());
                    }
                }
                return resultados;
            }

            @Override
            protected void done() {
                List<String> errores = new ArrayList<>();
                List<String> soloEnLinea = new ArrayList<>();
                try {
                    for (Object r : get()) {
                        if (r instanceof ArchivoContexto) {
                            ArchivoContexto contexto = (ArchivoContexto) r;
                            try {
                                sesion.agregarContexto(contexto);
                                if (!contexto.esLegibleLocalmente()) {
                                    soloEnLinea.add(contexto.getNombre());
                                }
                            } catch (IllegalArgumentException ex) {
                                errores.add(ex.getMessage());
                            }
                        } else {
                            errores.add(String.valueOf(r));
                        }
                    }
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    errores.add(mensajeDe(ex));
                }
                refrescarContextos();
                registrarCambio();
                if (!errores.isEmpty()) {
                    vista.mostrarAdvertencia("Algunos PDF no se agregaron", String.join("\n", errores));
                }
                if (!soloEnLinea.isEmpty() && !agente.leePdfCompletos()) {
                    vista.mostrarInformacion("PDF solo para la IA en línea",
                            "Estos PDF no tienen texto legible sin Internet:\n" + String.join("\n", soloEnLinea)
                                    + "\n\nSe enviarán completos cuando configures tu API key (botón ⚙). "
                                    + "Mientras tanto, el simulador local no puede usarlos.");
                }
            }
        }.execute();
    }

    private void quitarContexto(int indice) {
        if (estaGenerando()) {
            return;
        }
        int disponibles = sesion.getContextos().size();
        if (indice < disponibles) {
            sesion.quitarContexto(indice);
        } else {
            sesion.quitarContextoFaltante(indice - disponibles);
        }
        refrescarContextos();
        registrarCambio();
    }

    /** Lista los PDF disponibles y, al final, los que ya no se encuentran en su ruta original. */
    private void refrescarContextos() {
        List<String> nombres = new ArrayList<>();
        List<String> descripciones = new ArrayList<>();
        for (ArchivoContexto c : sesion.getContextos()) {
            nombres.add(c.getNombre());
            descripciones.add(c.getDescripcion());
        }
        for (ReferenciaContexto faltante : sesion.getContextosFaltantes()) {
            nombres.add(faltante.getNombre());
            descripciones.add("No se encuentra en " + faltante.getRuta());
        }
        documentView.mostrarContextos(nombres, descripciones);
        actualizarEstadoControles();
    }

    // ================================================================== Generación (SwingWorker)

    private void generarDesdeSeleccion(TipoMaterial tipo) {
        String seleccion = documentView.getTextoSeleccionado();
        if (seleccion == null || seleccion.trim().isEmpty()) {
            vista.mostrarAdvertencia("Sin selección",
                    "Resalta con el ratón un fragmento del documento y vuelve a intentarlo.");
            return;
        }
        generarMaterial(seleccion, tipo);
    }

    private void generarMaterial(String texto, TipoMaterial tipo) {
        if (estaGenerando()) {
            return;
        }
        String fuente = texto == null ? "" : texto;
        List<ArchivoContexto> contextos = new ArrayList<>(sesion.getContextos());
        if (fuente.trim().isEmpty() && contextos.isEmpty()) {
            vista.mostrarAdvertencia("Sin texto", "Primero abre un documento o agrega un PDF de contexto.");
            return;
        }
        // 1) El Modelo calcula el máximo según la información del texto (y de los PDF de contexto)
        int maximo = agente.calcularMaximo(fuente, contextos);
        if (maximo <= 0) {
            vista.mostrarAdvertencia("Texto insuficiente", !contextos.isEmpty() && !agente.leePdfCompletos()
                    ? "Los PDF de contexto no tienen texto legible sin Internet.\n"
                            + "Configura tu API key (botón ⚙) para que la IA en línea los lea completos."
                    : "No se encontraron conceptos suficientes en el texto.\n"
                            + "Prueba con un fragmento más largo o con oraciones completas.");
            return;
        }
        // Mapa mental e infografía producen un solo resultado: no se pregunta la cantidad
        if (tipo.esVisual()) {
            ejecutarAgente(tipo, fuente, 1, contextos);
            return;
        }
        // 2) Mini menú: ¿cuántas?
        String sustantivo = tipo == TipoMaterial.FLASHCARDS ? "flashcards" : "preguntas";
        Integer elegida = vista.pedirCantidad(sustantivo, maximo, LimitesGeneracion.predeterminado(maximo),
                explicarLimite(fuente, contextos, maximo));
        if (elegida == null) {
            return;   // el usuario canceló
        }
        // 3) Generación en segundo plano (los PDF de contexto viajan completos si el motor lo permite)
        ejecutarAgente(tipo, fuente, LimitesGeneracion.ajustar(elegida, maximo), contextos);
    }

    private String explicarLimite(String texto, List<ArchivoContexto> contextos, int maximo) {
        int palabras = LimitesGeneracion.contarPalabras(texto);
        String pdfs = contextos.isEmpty() ? "" : " + " + contextos.size()
                + (contextos.size() == 1 ? " PDF de contexto" : " PDF de contexto");
        if (agente.esSimulado()) {
            return "El simulador local detectó " + maximo + (maximo == 1 ? " concepto" : " conceptos")
                    + " (" + palabras + " palabras" + pdfs + "), así que no puede generar más.";
        }
        String estimado = contextos.isEmpty() ? ""
                : " Las palabras de los PDF que no se leen localmente se estiman por su tamaño.";
        return "Según la extensión (" + palabras + " palabras" + pdfs + ") se permite aproximadamente 1 por cada "
                + LimitesGeneracion.PALABRAS_POR_PREGUNTA + " palabras, con un tope de "
                + LimitesGeneracion.MAXIMO_ABSOLUTO + "." + estimado;
    }

    /**
     * Pide el material al {@link AgenteEstudio} en segundo plano y, al terminar, lo entrega en el
     * hilo de eventos (EDT). Con el simulador local se simulan los pasos y la latencia; con una
     * IA real (OpenRouter) solo se informa del progreso, sin esperas artificiales.
     */
    private void ejecutarAgente(TipoMaterial tipo, String fuente, int cantidad, List<ArchivoContexto> contextos) {
        final AgenteEstudio motor = agente;
        boolean simulado = motor.esSimulado();
        int numeroPdfs = contextos.size();
        String adjuntos = numeroPdfs == 0 ? "" : " y " + numeroPdfs + " PDF";
        interactiveView.mostrarCarga("Generando " + tipo.getEtiqueta().toLowerCase(java.util.Locale.ROOT) + "...",
                simulado ? PASOS_GENERACION[0] : "Enviando el texto" + adjuntos + " a " + motor.getNombre() + "...");
        SwingWorker<AgenteEstudio.Resultado, String> tarea = new SwingWorker<AgenteEstudio.Resultado, String>() {
            @Override
            protected AgenteEstudio.Resultado doInBackground() throws Exception {
                if (simulado) {
                    for (String paso : PASOS_GENERACION) {
                        publish(paso);
                        Thread.sleep(PAUSA_POR_PASO_MS);   // simula la latencia de un modelo de IA
                    }
                } else {
                    publish("Esperando la respuesta del modelo (puede tardar hasta un minuto)...");
                }
                return motor.ejecutar(tipo, fuente, cantidad, contextos);
            }

            @Override
            protected void process(List<String> pasos) {
                interactiveView.actualizarPasoCarga(pasos.get(pasos.size() - 1));
            }

            @Override
            protected void done() {
                tareaActual = null;
                String aviso = null;
                try {
                    AgenteEstudio.Resultado resultado = get();
                    aviso = resultado.aviso;
                    ultimoMotor = resultado.motor;
                    if (resultado.estaVacio()) {
                        vista.mostrarAdvertencia("Sin resultados",
                                "No se encontraron conceptos suficientes en el texto.\n"
                                        + "Prueba con un fragmento más largo o con oraciones completas.");
                    } else {
                        aplicarResultado(resultado);
                        registrarCambio();
                    }
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarError("Error al generar", mensajeDe(ex));
                }
                mostrarVistaSegunModo();
                actualizarTitulo();
                if (aviso != null) {
                    vista.mostrarAdvertencia("Aviso de la IA", aviso);
                }
            }
        };
        iniciarTarea(tarea);
    }

    /** Guarda en la sesión el contenido que devolvió el agente. */
    private void aplicarResultado(AgenteEstudio.Resultado resultado) {
        switch (resultado.tipo) {
            case FLASHCARDS:
                sesion.cargarFlashcards(resultado.flashcards);
                break;
            case EXAMEN:
                sesion.cargarExamen(resultado.preguntas);
                break;
            case MAPA_MENTAL:
                sesion.cargarMapaMental(resultado.mapaMental);
                break;
            default:
                sesion.cargarInfografia(resultado.infografia);
        }
    }

    private void iniciarTarea(SwingWorker<?, ?> tarea) {
        tareaActual = tarea;
        actualizarEstadoControles();
        tarea.execute();
    }

    private boolean estaGenerando() {
        return tareaActual != null && !tareaActual.isDone();
    }

    // ================================================================== Flashcards

    private void voltearTarjeta() {
        sesion.voltearFlashcard();
        mostrarFlashcardActual();
    }

    private void navegarFlashcard(boolean haciaAdelante) {
        boolean movio = haciaAdelante ? sesion.siguienteFlashcard() : sesion.anteriorFlashcard();
        if (movio) {
            mostrarFlashcardActual();
        }
    }

    /** Edición en línea del lado visible de la tarjeta (pregunta o respuesta). */
    private void editarFlashcard() {
        Flashcard actual = sesion.getFlashcardActual();
        if (actual == null || flashcardView.estaEditando()) {
            return;
        }
        flashcardView.iniciarEdicion(sesion.isRespuestaVisible() ? actual.getRespuesta() : actual.getPregunta());
    }

    private void guardarEdicionFlashcard() {
        Flashcard actual = sesion.getFlashcardActual();
        if (actual == null) {
            return;
        }
        String texto = flashcardView.getTextoEditado();
        if (texto.isEmpty()) {
            vista.mostrarAdvertencia("Texto vacío", "La tarjeta no puede quedar vacía.");
            return;
        }
        if (sesion.isRespuestaVisible()) {
            sesion.editarFlashcardActual(actual.getPregunta(), texto);
        } else {
            sesion.editarFlashcardActual(texto, actual.getRespuesta());
        }
        mostrarFlashcardActual();
        registrarCambio();
    }

    private void eliminarFlashcard() {
        if (sesion.getFlashcardActual() == null) {
            return;
        }
        if (vista.confirmar("¿Eliminar esta flashcard? Esta acción no se puede deshacer.", "Eliminar flashcard")) {
            sesion.eliminarFlashcardActual();
            registrarCambio();
        }
        mostrarVistaSegunModo();
    }

    private void mostrarFlashcardActual() {
        Flashcard actual = sesion.getFlashcardActual();
        if (actual == null) {
            mostrarVistaSegunModo();
            return;
        }
        boolean respuesta = sesion.isRespuestaVisible();
        flashcardView.mostrarTarjeta(respuesta ? actual.getRespuesta() : actual.getPregunta(), respuesta,
                sesion.getIndiceFlashcard() + 1, sesion.getTotalFlashcards());
    }

    // ================================================================== Examen

    private void confirmarRespuesta() {
        PreguntaExamen actual = sesion.getPreguntaActual();
        int seleccion = examenView.getIndiceSeleccionado();
        if (actual == null || actual.isConfirmada()) {
            return;
        }
        if (seleccion < 0) {
            vista.mostrarAdvertencia("Sin respuesta", "Selecciona una opción antes de confirmar.");
            return;
        }
        sesion.responderPreguntaActual(seleccion);
        mostrarPreguntaActual();
        registrarCambio();
    }

    /** Al pasar la última pregunta se registra el intento en el historial del cuaderno. */
    private void siguientePregunta() {
        sesion.avanzarPregunta();
        if (sesion.getModo() == SesionEstudio.Modo.RESULTADO && sesion.getCuaderno() != null
                && sesion.getTotalPreguntas() > 0) {
            sesion.getCuaderno().registrarIntento(sesion.contarAciertos(), sesion.getTotalPreguntas());
            registrarCambio();
        }
        mostrarVistaSegunModo();
    }

    /** Edición en línea: enunciado, 4 opciones y cuál es la correcta. */
    private void editarPregunta() {
        PreguntaExamen actual = sesion.getPreguntaActual();
        if (actual == null || examenView.estaEditando()) {
            return;
        }
        examenView.iniciarEdicion(actual.getEnunciado(), actual.getOpciones(), actual.getIndiceCorrecto());
    }

    private void guardarEdicionPregunta() {
        if (sesion.getPreguntaActual() == null) {
            return;
        }
        int correcta = examenView.getCorrectaEditada();
        if (correcta < 0) {
            vista.mostrarAdvertencia("Falta la respuesta correcta", "Marca cuál de las opciones es la correcta.");
            return;
        }
        try {
            // El Modelo valida (enunciado y opciones no vacíos); si falla, se avisa y se sigue editando
            sesion.editarPreguntaActual(examenView.getEnunciadoEditado(), examenView.getOpcionesEditadas(), correcta);
            mostrarPreguntaActual();
            registrarCambio();
        } catch (IllegalArgumentException ex) {
            vista.mostrarAdvertencia("Datos incompletos", ex.getMessage());
        }
    }

    private void eliminarPregunta() {
        if (sesion.getPreguntaActual() == null) {
            return;
        }
        if (vista.confirmar("¿Eliminar esta pregunta del examen?", "Eliminar pregunta")) {
            sesion.eliminarPreguntaActual();
            registrarCambio();
        }
        mostrarVistaSegunModo();
    }

    private void repetirExamen() {
        sesion.reiniciarExamen();
        registrarCambio();
        mostrarVistaSegunModo();
    }

    private void mostrarPreguntaActual() {
        PreguntaExamen actual = sesion.getPreguntaActual();
        if (actual == null) {
            mostrarVistaSegunModo();
            return;
        }
        examenView.mostrarPregunta(actual.getEnunciado(), actual.getOpciones(),
                sesion.getIndicePregunta() + 1, sesion.getTotalPreguntas(),
                actual.isConfirmada(), actual.getIndiceSeleccionado(), actual.getIndiceCorrecto());
    }

    // ================================================================== Exportación (FileWriter)

    private void exportarMaterial() {
        TipoMaterial tipo = sesion.getMaterialExportable();
        Documento documento = sesion.getDocumento() != null ? sesion.getDocumento()
                : new Documento("contexto_pdf.txt", "", null);   // material generado solo con PDF de contexto
        if (tipo == null) {
            vista.mostrarAdvertencia("Nada que exportar", "Genera flashcards o un examen antes de exportar.");
            return;
        }
        File destino = vista.seleccionarDestinoExportacion(documento.getNombreBase() + "_" + tipo.getSufijoArchivo());
        if (destino == null) {
            return;
        }
        try {
            int cantidad;
            if (tipo == TipoMaterial.FLASHCARDS) {
                exportador.exportarFlashcards(sesion.getListaFlashcards(), destino, documento.getNombreArchivo());
                cantidad = sesion.getTotalFlashcards();
            } else {
                exportador.exportarExamen(sesion.getListaPreguntas(), destino, documento.getNombreArchivo());
                cantidad = sesion.getTotalPreguntas();
            }
            vista.mostrarInformacion("Exportación completada",
                    "Se guardaron " + cantidad + (tipo == TipoMaterial.FLASHCARDS ? " flashcards" : " preguntas")
                            + " en:\n" + destino.getAbsolutePath()
                            + (tipo == TipoMaterial.EXAMEN ? "\n\nLas respuestas correctas van marcadas con [X]." : ""));
        } catch (IOException ex) {
            vista.mostrarError("Error al exportar", "No se pudo escribir el archivo:\n" + ex.getMessage());
        }
    }

    // ================================================================== Configuración de IA (API key)

    /** Verifica la clave escrita (o la guardada) sin gastar peticiones de modelos. */
    private void verificarClave() {
        String escrita = panelConfiguracion.getClaveEscrita();
        ConfiguracionIA aProbar = escrita.isEmpty() ? configuracion : configuracion.conClave(escrita);
        if (!aProbar.tieneClave()) {
            panelConfiguracion.mostrarResultadoClave("Escribe una API key o guarda una primero.", TipoMensaje.ERROR);
            return;
        }
        panelConfiguracion.setOcupado(true);
        panelConfiguracion.mostrarResultadoClave("Consultando OpenRouter...", TipoMensaje.INFORMACION);
        new SwingWorker<ClienteOpenRouter.InfoClave, Void>() {
            @Override
            protected ClienteOpenRouter.InfoClave doInBackground() {
                return new ClienteOpenRouter(aProbar).verificarClave();
            }

            @Override
            protected void done() {
                panelConfiguracion.setOcupado(false);
                try {
                    panelConfiguracion.mostrarResultadoClave(get().resumen()
                            + (escrita.isEmpty() ? "" : "\nPulsa «Guardar» para usarla."), TipoMensaje.EXITO);
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    panelConfiguracion.mostrarResultadoClave(mensajeDe(ex), TipoMensaje.ERROR);
                }
            }
        }.execute();
    }

    /**
     * Verifica la clave escrita y la guarda. Si OpenRouter la rechaza (401) no se guarda;
     * si no se pudo verificar por otra causa (p. ej. sin Internet), se guarda y se avisa.
     */
    private void guardarClave() {
        String escrita = panelConfiguracion.getClaveEscrita();
        if (escrita.isEmpty()) {
            panelConfiguracion.mostrarResultadoClave("Pega tu API key en el campo de arriba.", TipoMensaje.ERROR);
            return;
        }
        ConfiguracionIA candidata = configuracion.conClave(escrita);
        panelConfiguracion.setOcupado(true);
        panelConfiguracion.mostrarResultadoClave("Verificando la clave con OpenRouter...", TipoMensaje.INFORMACION);
        new SwingWorker<String, Void>() {
            private boolean rechazada;

            @Override
            protected String doInBackground() throws IOException {
                String verificacion;
                try {
                    verificacion = new ClienteOpenRouter(candidata).verificarClave().resumen();
                } catch (ExcepcionIA e) {
                    if (e.getMessage() != null && e.getMessage().contains("(401)")) {
                        rechazada = true;
                        return e.getMessage();
                    }
                    verificacion = "No se pudo verificar ahora (" + e.getMessage() + "), pero se guardó.";
                }
                File archivo = ConfiguracionIA.guardarClave(ControladorPrincipal.class, configuracion, escrita);
                return verificacion + "\nGuardada en: " + archivo.getAbsolutePath();
            }

            @Override
            protected void done() {
                panelConfiguracion.setOcupado(false);
                try {
                    String mensaje = get();
                    if (rechazada) {
                        panelConfiguracion.mostrarResultadoClave("No se guardó: " + mensaje, TipoMensaje.ERROR);
                        return;
                    }
                    panelConfiguracion.limpiarCampoClave();
                    recargarConfiguracion();
                    panelConfiguracion.mostrarResultadoClave(mensaje, TipoMensaje.EXITO);
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    panelConfiguracion.mostrarResultadoClave("No se pudo guardar el archivo: " + mensajeDe(ex),
                            TipoMensaje.ERROR);
                }
            }
        }.execute();
    }

    private void eliminarClave() {
        if (!vista.confirmar("¿Quitar la API key guardada? DocuMentor usará el simulador local (sin Internet).",
                "Quitar API key")) {
            return;
        }
        try {
            ConfiguracionIA.guardarClave(ControladorPrincipal.class, configuracion, "");
            recargarConfiguracion();
            panelConfiguracion.mostrarResultadoClave(configuracion.tieneClave()
                    ? "Se quitó del archivo, pero sigue activa la variable de entorno OPENROUTER_API_KEY."
                    : "Clave eliminada. Ahora se usa el simulador local.", TipoMensaje.INFORMACION);
        } catch (IOException ex) {
            panelConfiguracion.mostrarResultadoClave("No se pudo modificar el archivo: " + ex.getMessage(),
                    TipoMensaje.ERROR);
        }
    }

    /** Vuelve a leer documentor.properties y cambia de motor sin reiniciar la app. */
    private void recargarConfiguracion() {
        configuracion = ConfiguracionIA.cargar(ControladorPrincipal.class);
        agente = AgenteEstudio.crear(configuracion);
        ultimoMotor = null;
        crearSincronizador();
        actualizarEstadoIA();
        actualizarEstadoNube(null);
    }

    private void actualizarEstadoIA() {
        String ubicacion = configuracion.getArchivoOrigen() != null
                ? configuracion.getArchivoOrigen().getAbsolutePath()
                : "documentor.properties (se crea al guardar, junto a DocuMentor.jar)";
        if (configuracion.tieneClave() && configuracion.getArchivoOrigen() == null) {
            ubicacion = configuracion.getOrigenClave();
        }
        panelConfiguracion.mostrarEstadoIA(agente.getNombre(), !agente.esSimulado(),
                configuracion.tieneClave() ? configuracion.getClaveEnmascarada() : null, ubicacion);
        actualizarTitulo();
    }

    private void actualizarTitulo() {
        vista.setTitle("DocuMentor — " + (ultimoMotor != null ? ultimoMotor : agente.getNombre()));
    }

    // ================================================================== Apariencia

    private void alternarTema() {
        GestorTema.alternar();
        vista.aplicarTema();
        preferencias.setTema(GestorTema.esOscuro() ? PreferenciasUsuario.TEMA_OSCURO : PreferenciasUsuario.TEMA_CLARO);
        guardarPreferencias();
    }

    private void cambiarZoom(int delta) {
        int nuevo = Math.max(TAMANO_FUENTE_MINIMO,
                Math.min(TAMANO_FUENTE_MAXIMO, documentView.getTamanoFuente() + delta));
        documentView.actualizarZoom(nuevo, nuevo < TAMANO_FUENTE_MAXIMO, nuevo > TAMANO_FUENTE_MINIMO);
    }

    // ================================================================== Sincronización Vista ↔ Modelo

    /** Muestra la tarjeta del CardLayout que corresponde al estado del Modelo. */
    private void mostrarVistaSegunModo() {
        switch (sesion.getModo()) {
            case FLASHCARDS:
                mostrarFlashcardActual();
                interactiveView.mostrarFlashcards();
                flashcardView.solicitarFoco();
                break;
            case EXAMEN:
                mostrarPreguntaActual();
                interactiveView.mostrarExamen();
                break;
            case RESULTADO:
                interactiveView.mostrarResultado(sesion.contarAciertos(), sesion.getTotalPreguntas(),
                        sesion.contarSinResponder());
                break;
            case VACIO:
            default:
                interactiveView.mostrarVacio();
        }
        actualizarEstadoControles();
    }

    private void actualizarEstadoControles() {
        boolean generando = estaGenerando();
        boolean hayTexto = sesion.tieneDocumento();
        String seleccion = documentView.getTextoSeleccionado();
        boolean haySeleccion = seleccion != null && !seleccion.trim().isEmpty();
        SesionEstudio.Modo modo = sesion.getModo();

        headerView.getBtnAbrirDocumento().setEnabled(!generando);
        headerView.getBtnExportar().setEnabled(!generando && sesion.getMaterialExportable() != null);
        documentView.habilitarGeneracion(sesion.tieneFuenteDeGeneracion() && !generando);
        documentView.habilitarAgregarContexto(!generando, sesion.getContextos().size());
        documentView.habilitarGeneracionSeleccion(hayTexto && haySeleccion && !generando);
        documentView.resaltarModo(modo == SesionEstudio.Modo.FLASHCARDS,
                modo == SesionEstudio.Modo.EXAMEN || modo == SesionEstudio.Modo.RESULTADO);
    }

    private static String mensajeDe(ExecutionException ex) {
        Throwable causa = ex.getCause() != null ? ex.getCause() : ex;
        return causa.getMessage() != null ? causa.getMessage() : causa.getClass().getSimpleName();
    }
}
