package documentor.controlador;

import documentor.modelo.ArchivoContexto;
import documentor.modelo.CuadernoEstudio;
import documentor.modelo.Documento;
import documentor.modelo.ExportadorMaterial;
import documentor.modelo.Infografia;
import documentor.modelo.Flashcard;
import documentor.modelo.LectorDocumentos;
import documentor.modelo.LimitesGeneracion;
import documentor.modelo.MapaMental;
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
import documentor.vista.BarraEstadoView;
import documentor.vista.DocumentView;
import documentor.vista.ExamenView;
import documentor.vista.FlashcardView;
import documentor.vista.GestorTema;
import documentor.vista.HeaderView;
import documentor.vista.InfografiaView;
import documentor.vista.InteractiveView;
import documentor.vista.MapaMentalView;
import documentor.vista.PanelCuadernos;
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
import java.util.HashSet;
import java.util.List;
import java.util.Set;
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
    private boolean ultimoUsoRespaldo;

    // Sprint 5 (v1.2): panel de cuadernos, barra de estado y pestañas
    private final PanelCuadernos panelCuadernos;
    private final BarraEstadoView barraEstado;
    private final Timer temporizadorBusqueda;
    private TipoMaterial herramientaActiva = TipoMaterial.FLASHCARDS;
    private boolean examenEnResultado;
    private final Set<String> rutasModificadas = new HashSet<>();
    private MapaMental mapaMostrado;        // evita redibujar (y perder el zoom) al volver a la pestaña
    private Infografia infografiaMostrada;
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
        this.panelCuadernos = vista.getPanelCuadernos();
        this.barraEstado = vista.getBarraEstado();
        this.temporizadorBusqueda = new Timer(250, e -> refrescarCuadernos());
        this.temporizadorBusqueda.setRepeats(false);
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
        if (Math.abs(preferencias.getEscalaFuente() - 1.0) > 0.001) {
            vista.aplicarEscala((float) preferencias.getEscalaFuente());
        }
        GestorTema.setCompacta(preferencias.isCompacta());
        interactiveView.aplicarDensidad();
        actualizarAjustesVisuales();
        sesion.abrirCuaderno(CuadernoEstudio.crearNuevo(TITULO_CUADERNO_NUEVO), null, null);
        actualizarCuadernoActivo();
        actualizarEstadoIA();
        mostrarVistaSegunModo();
        vista.setVisible(true);
        abrirCuadernoMasReciente();
        refrescarCuadernos();
        consultarCuota();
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

        headerView.getBtnAlternarCuadernos().addActionListener(e -> vista.alternarCuadernos());

        // Columna de cuadernos (DM-88)
        panelCuadernos.getBtnNuevoCuaderno().addActionListener(e -> nuevoCuaderno());
        panelCuadernos.setAccionAbrir(this::abrirCuadernoPorId);
        panelCuadernos.setAccionRenombrar(this::renombrarCuaderno);
        panelCuadernos.setAccionEliminar(this::eliminarCuaderno);
        panelCuadernos.getTxtBuscarCuaderno().getDocument().addDocumentListener(new javax.swing.event.DocumentListener() {
            @Override
            public void insertUpdate(javax.swing.event.DocumentEvent e) {
                temporizadorBusqueda.restart();
            }

            @Override
            public void removeUpdate(javax.swing.event.DocumentEvent e) {
                temporizadorBusqueda.restart();
            }

            @Override
            public void changedUpdate(javax.swing.event.DocumentEvent e) {
                temporizadorBusqueda.restart();
            }
        });

        // Pestañas, escala y densidad (DM-87 / DM-95)
        interactiveView.setAccionPestana(this::cambiarHerramienta);
        interactiveView.getBtnGenerarHerramienta().addActionListener(e -> generarMaterial(
                documentView.getTextoCompleto(), tipoDe(interactiveView.getHerramientaActiva())));
        interactiveView.getBtnReducirTexto().addActionListener(e -> cambiarEscala(-PASO_ESCALA));
        interactiveView.getBtnAmpliarTexto().addActionListener(e -> cambiarEscala(PASO_ESCALA));
        interactiveView.getBtnDensidad().addActionListener(e -> alternarDensidad());
        interactiveView.getMapaMentalView().getBtnExportarPng().addActionListener(e -> exportarMapaMental());
        interactiveView.getInfografiaView().getBtnExportarPng().addActionListener(e -> exportarInfografia(false));
        interactiveView.getInfografiaView().getBtnExportarHtml().addActionListener(e -> exportarInfografia(true));

        // Fuentes (DM-90)
        documentView.getBtnEditarTexto().addActionListener(e -> alternarEdicionTexto());
        documentView.setAccionUbicarContexto(this::ubicarContexto);
        documentView.getBtnGenerarSeleccion().addActionListener(e -> documentView.mostrarMenuSeleccion());
        documentView.getMniFlashcardsSeleccion().addActionListener(e -> generarDesdeSeleccion(TipoMaterial.FLASHCARDS));
        documentView.getMniExamenSeleccion().addActionListener(e -> generarDesdeSeleccion(TipoMaterial.EXAMEN));
        documentView.getMniMapaSeleccion().addActionListener(e -> generarDesdeSeleccion(TipoMaterial.MAPA_MENTAL));
        documentView.getMniInfografiaSeleccion().addActionListener(e -> generarDesdeSeleccion(TipoMaterial.INFOGRAFIA));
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
        confirmarEdicionTexto();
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
                    actualizarCuadernoActivo();
                    registrarCambio();
                    refrescarCuadernos();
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
            rutasModificadas.clear();
            examenEnResultado = false;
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
        barraEstado.mostrarGuardado("Guardado localmente · " + new java.text.SimpleDateFormat("HH:mm")
                .format(new java.util.Date()), BarraEstadoView.Estado.CORRECTO);
        refrescarCuadernos();
        programarSincronizacion();
    }

    private void alFallarGuardado(String mensaje) {
        barraEstado.mostrarGuardado("No se pudo guardar", BarraEstadoView.Estado.ERROR);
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
                Set<String> modificadas = new HashSet<>();
                for (ReferenciaContexto referencia : cuaderno.getContextos()) {
                    ReferenciaContexto.Estado estado = referencia.revisarEstado();
                    if (estado == ReferenciaContexto.Estado.NO_ENCONTRADO) {
                        faltantes.add(referencia);
                        continue;
                    }
                    if (estado == ReferenciaContexto.Estado.MODIFICADO) {
                        modificadas.add(referencia.getArchivo().getAbsolutePath());
                    }
                    try {
                        disponibles.add(ArchivoContexto.crear(referencia.getArchivo(), lector));
                    } catch (IOException e) {
                        faltantes.add(referencia);
                    }
                }
                return new Object[]{disponibles, faltantes, modificadas};
            }

            @Override
            @SuppressWarnings("unchecked")
            protected void done() {
                tareaActual = null;
                try {
                    Object[] r = get();
                    sesion.abrirCuaderno(cuaderno, (List<ArchivoContexto>) r[0], (List<ReferenciaContexto>) r[1]);
                    rutasModificadas.clear();
                    rutasModificadas.addAll((Set<String>) r[2]);
                    examenEnResultado = false;
                    herramientaActiva = sesion.getModo() == SesionEstudio.Modo.EXAMEN ? TipoMaterial.EXAMEN
                            : sesion.getModo() == SesionEstudio.Modo.MAPA_MENTAL ? TipoMaterial.MAPA_MENTAL
                            : sesion.getModo() == SesionEstudio.Modo.INFOGRAFIA ? TipoMaterial.INFOGRAFIA
                            : TipoMaterial.FLASHCARDS;
                    Documento documento = sesion.getDocumento();
                    if (documento != null) {
                        documentView.mostrarDocumento(documento.getNombreArchivo(), documento.getContenido());
                    } else {
                        documentView.mostrarSinDocumento();
                    }
                    refrescarContextos();
                    actualizarCuadernoActivo();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarError("No se pudo abrir el cuaderno", mensajeDe(ex));
                }
                mostrarVistaSegunModo();
                refrescarCuadernos();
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

    // ================================================================== Panel de cuadernos (DM-88)

    /** Vuelve a leer la lista (o la búsqueda) en segundo plano y la muestra. */
    private void refrescarCuadernos() {
        final String busqueda = panelCuadernos.getTxtBuscarCuaderno().getText().trim();
        new SwingWorker<List<ResumenCuaderno>, Void>() {
            @Override
            protected List<ResumenCuaderno> doInBackground() throws IOException {
                return busqueda.isEmpty() ? almacen.listar() : almacen.buscar(busqueda);
            }

            @Override
            protected void done() {
                try {
                    List<ResumenCuaderno> lista = get();
                    if (!busqueda.equals(panelCuadernos.getTxtBuscarCuaderno().getText().trim())) {
                        return;   // el usuario siguió escribiendo: llegará otra búsqueda
                    }
                    CuadernoEstudio activo = sesion.getCuaderno();
                    List<PanelCuadernos.Elemento> elementos = new ArrayList<>();
                    boolean activoEnLista = false;
                    for (ResumenCuaderno r : lista) {
                        boolean esActivo = activo != null && r.getId().equals(activo.getId());
                        activoEnLista |= esActivo;
                        elementos.add(new PanelCuadernos.Elemento(r.getId(), esActivo ? activo.getTitulo() : r.getTitulo(),
                                detalleCuaderno(r.getResumenFuentes(), r.getTotalFlashcards(), r.getTotalPreguntas(),
                                        r.getActualizadoEn())));
                    }
                    if (activo != null && !activoEnLista && busqueda.isEmpty()) {
                        elementos.add(0, new PanelCuadernos.Elemento(activo.getId(), activo.getTitulo(),
                                "Nuevo · aún sin guardar"));
                    }
                    panelCuadernos.mostrarCuadernos(elementos, activo == null ? null : activo.getId(), busqueda);
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    panelCuadernos.mostrarCuadernos(java.util.Collections.<PanelCuadernos.Elemento>emptyList(), null,
                            busqueda);
                }
            }
        }.execute();
    }

    private static String detalleCuaderno(String fuentes, int flashcards, int preguntas, long fecha) {
        List<String> partes = new ArrayList<>();
        partes.add(fuentes);
        if (flashcards > 0) {
            partes.add(flashcards + " tarjetas");
        }
        if (preguntas > 0) {
            partes.add(preguntas + " preguntas");
        }
        partes.add(fechaCorta(fecha));
        return String.join(" · ", partes);
    }

    /** «hoy 14:32», «ayer» o «12 nov». */
    private static String fechaCorta(long milisegundos) {
        java.util.Calendar hoy = java.util.Calendar.getInstance();
        java.util.Calendar fecha = java.util.Calendar.getInstance();
        fecha.setTimeInMillis(milisegundos);
        boolean mismoAnio = hoy.get(java.util.Calendar.YEAR) == fecha.get(java.util.Calendar.YEAR);
        int dias = hoy.get(java.util.Calendar.DAY_OF_YEAR) - fecha.get(java.util.Calendar.DAY_OF_YEAR);
        if (mismoAnio && dias == 0) {
            return "hoy " + new java.text.SimpleDateFormat("HH:mm").format(new java.util.Date(milisegundos));
        }
        if (mismoAnio && dias == 1) {
            return "ayer";
        }
        return new java.text.SimpleDateFormat(mismoAnio ? "d MMM" : "d MMM yyyy", new java.util.Locale("es", "MX"))
                .format(new java.util.Date(milisegundos)).replace(".", "");
    }

    private void actualizarCuadernoActivo() {
        CuadernoEstudio activo = sesion.getCuaderno();
        headerView.mostrarCuadernoActivo(activo == null ? null : activo.getTitulo());
    }

    /** «+ Nuevo cuaderno»: guarda el actual y abre uno vacío. */
    private void nuevoCuaderno() {
        if (estaGenerando()) {
            return;
        }
        confirmarEdicionTexto();
        registrarCambio();
        sesion.abrirCuaderno(CuadernoEstudio.crearNuevo(TITULO_CUADERNO_NUEVO), null, null);
        rutasModificadas.clear();
        examenEnResultado = false;
        herramientaActiva = TipoMaterial.FLASHCARDS;
        documentView.mostrarSinDocumento();
        refrescarContextos();
        actualizarCuadernoActivo();
        panelCuadernos.getTxtBuscarCuaderno().setText("");
        refrescarCuadernos();
        mostrarVistaSegunModo();
    }

    /** Clic en la lista: guarda el cuaderno actual y abre el elegido. */
    private void abrirCuadernoPorId(String id) {
        CuadernoEstudio actual = sesion.getCuaderno();
        if (actual != null && actual.getId().equals(id)) {
            return;
        }
        if (estaGenerando()) {
            refrescarCuadernos();   // devuelve la selección al cuaderno activo
            return;
        }
        confirmarEdicionTexto();
        registrarCambio();
        interactiveView.mostrarCarga("Abriendo cuaderno...", "");
        SwingWorker<CuadernoEstudio, Void> tarea = new SwingWorker<CuadernoEstudio, Void>() {
            @Override
            protected CuadernoEstudio doInBackground() throws IOException {
                guardado.esperarGuardadoEnCurso();
                return almacen.cargar(id);
            }

            @Override
            protected void done() {
                tareaActual = null;
                try {
                    abrirCuaderno(get());
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarError("No se pudo abrir el cuaderno", mensajeDe(ex));
                    mostrarVistaSegunModo();
                    refrescarCuadernos();
                }
            }
        };
        iniciarTarea(tarea);
    }

    private void renombrarCuaderno(String id) {
        CuadernoEstudio activo = sesion.getCuaderno();
        boolean esActivo = activo != null && activo.getId().equals(id);
        String actual = esActivo ? activo.getTitulo() : null;
        if (actual == null) {
            for (ResumenCuaderno r : listarSinFallar()) {
                if (r.getId().equals(id)) {
                    actual = r.getTitulo();
                }
            }
        }
        String nuevo = vista.pedirTexto("Renombrar cuaderno", "Nuevo nombre del cuaderno:", actual);
        if (nuevo == null || nuevo.trim().isEmpty() || nuevo.trim().equals(actual)) {
            return;
        }
        if (esActivo) {
            activo.setTitulo(nuevo);
            actualizarCuadernoActivo();
            registrarCambio();
            refrescarCuadernos();
            return;
        }
        new SwingWorker<Void, Void>() {
            @Override
            protected Void doInBackground() throws IOException {
                almacen.renombrar(id, nuevo);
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
                    vista.mostrarError("No se pudo renombrar", mensajeDe(ex));
                }
                refrescarCuadernos();
            }
        }.execute();
    }

    /** Lista para diálogos rápidos (el índice es pequeño). */
    private List<ResumenCuaderno> listarSinFallar() {
        try {
            return almacen.listar();
        } catch (IOException e) {
            return java.util.Collections.emptyList();
        }
    }

    private void eliminarCuaderno(String id) {
        if (estaGenerando()) {
            return;
        }
        CuadernoEstudio activo = sesion.getCuaderno();
        boolean esActivo = activo != null && activo.getId().equals(id);
        String titulo = esActivo ? activo.getTitulo() : "este cuaderno";
        for (ResumenCuaderno r : listarSinFallar()) {
            if (r.getId().equals(id)) {
                titulo = r.getTitulo();
            }
        }
        if (!vista.confirmar("¿Eliminar «" + titulo + "»?\nSe borran sus fuentes guardadas, su material y su historial"
                + (sincronizador.estaActiva() ? " (también del respaldo en Supabase)" : "")
                + ".\nEsta acción no se puede deshacer.", "Eliminar cuaderno")) {
            return;
        }
        guardado.descartar(id);
        final SincronizadorNube nube = sincronizador;
        new SwingWorker<Void, Void>() {
            @Override
            protected Void doInBackground() throws IOException {
                guardado.esperarGuardadoEnCurso();
                almacen.eliminar(id);
                if (nube.estaActiva()) {
                    nube.registrarEliminacion(id);
                }
                return null;
            }

            @Override
            protected void done() {
                try {
                    get();
                    if (esActivo) {
                        sesion.abrirCuaderno(CuadernoEstudio.crearNuevo(TITULO_CUADERNO_NUEVO), null, null);
                        rutasModificadas.clear();
                        documentView.mostrarSinDocumento();
                        refrescarContextos();
                        actualizarCuadernoActivo();
                        mostrarVistaSegunModo();
                        abrirCuadernoMasReciente();
                    }
                    programarSincronizacion();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarError("No se pudo eliminar", mensajeDe(ex));
                }
                refrescarCuadernos();
            }
        }.execute();
    }

    // ================================================================== Fuentes: edición y PDF movidos (DM-90)

    private void alternarEdicionTexto() {
        if (estaGenerando()) {
            return;
        }
        if (!documentView.estaEditando()) {
            documentView.iniciarEdicion();
            actualizarEstadoControles();
            return;
        }
        confirmarEdicionTexto();
        mostrarVistaSegunModo();
    }

    /** Si el usuario estaba editando el texto, guarda lo escrito en el cuaderno. */
    private void confirmarEdicionTexto() {
        if (!documentView.estaEditando()) {
            return;
        }
        String texto = documentView.getTextoCompleto();
        documentView.terminarEdicion();
        Documento antes = sesion.getDocumento();
        if (antes == null && texto.trim().isEmpty()) {
            return;
        }
        if (antes != null && antes.getContenido().equals(texto)) {
            return;
        }
        sesion.actualizarTextoDocumento(texto);
        Documento despues = sesion.getDocumento();
        documentView.mostrarDocumento(despues.getNombreArchivo(), despues.getContenido());
        CuadernoEstudio activo = sesion.getCuaderno();
        if (activo != null && antes == null && TITULO_CUADERNO_NUEVO.equals(activo.getTitulo())) {
            activo.setTitulo("Notas " + fechaCorta(System.currentTimeMillis()));
            actualizarCuadernoActivo();
        }
        registrarCambio();
    }

    /** «Ubicar»: el usuario indica dónde quedó un PDF de contexto que se movió. */
    private void ubicarContexto(int indice) {
        int disponibles = sesion.getContextos().size();
        if (estaGenerando() || indice < disponibles) {
            return;
        }
        int posicionFaltante = indice - disponibles;
        ReferenciaContexto faltante = sesion.getContextosFaltantes().get(posicionFaltante);
        File nuevo = vista.seleccionarPdfMovido(faltante.getNombre());
        if (nuevo == null) {
            return;
        }
        new SwingWorker<ArchivoContexto, Void>() {
            @Override
            protected ArchivoContexto doInBackground() throws IOException {
                return ArchivoContexto.crear(nuevo, lector);
            }

            @Override
            protected void done() {
                try {
                    ArchivoContexto contexto = get();
                    sesion.agregarContexto(contexto);
                    sesion.quitarContextoFaltante(posicionFaltante);
                    refrescarContextos();
                    registrarCambio();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    vista.mostrarAdvertencia("No se pudo usar ese PDF", mensajeDe(ex));
                } catch (IllegalArgumentException ex) {
                    vista.mostrarAdvertencia("No se pudo usar ese PDF", ex.getMessage());
                }
            }
        }.execute();
    }

    // ================================================================== Pestañas de herramientas (DM-87)

    private static InteractiveView.Herramienta herramientaDe(TipoMaterial tipo) {
        return InteractiveView.Herramienta.valueOf(tipo.name());
    }

    private static TipoMaterial tipoDe(InteractiveView.Herramienta herramienta) {
        return TipoMaterial.valueOf(herramienta.name());
    }

    /** Cambia de pestaña sin regenerar: muestra el material de esa herramienta o su estado vacío. */
    private void cambiarHerramienta(InteractiveView.Herramienta herramienta) {
        if (estaGenerando() || flashcardView.estaEditando() || examenView.estaEditando()) {
            interactiveView.marcarPestana(herramientaDe(herramientaActiva));
            return;
        }
        if (sesion.getModo() == SesionEstudio.Modo.RESULTADO) {
            examenEnResultado = true;
        }
        herramientaActiva = tipoDe(herramienta);
        switch (herramientaActiva) {
            case FLASHCARDS:
                sesion.cambiarModo(sesion.getTotalFlashcards() > 0 ? SesionEstudio.Modo.FLASHCARDS : SesionEstudio.Modo.VACIO);
                break;
            case EXAMEN:
                sesion.cambiarModo(sesion.getTotalPreguntas() == 0 ? SesionEstudio.Modo.VACIO
                        : examenEnResultado ? SesionEstudio.Modo.RESULTADO : SesionEstudio.Modo.EXAMEN);
                break;
            case MAPA_MENTAL:
                sesion.cambiarModo(sesion.getMapaMental() != null ? SesionEstudio.Modo.MAPA_MENTAL : SesionEstudio.Modo.VACIO);
                break;
            default:
                sesion.cambiarModo(sesion.getInfografia() != null ? SesionEstudio.Modo.INFOGRAFIA : SesionEstudio.Modo.VACIO);
        }
        mostrarVistaSegunModo();
    }

    // ================================================================== Mapa mental e infografía (DM-91 / DM-94 / DM-95)

    /** Pasa el mapa del Modelo a la vista (solo si cambió, para conservar zoom y colapsos). */
    private void mostrarMapaMental(MapaMental mapa) {
        if (mapa == mapaMostrado) {
            return;
        }
        List<MapaMentalView.Rama> ramas = new ArrayList<>();
        for (MapaMental.Rama rama : mapa.getRamas()) {
            List<MapaMentalView.Hoja> hojas = new ArrayList<>();
            for (MapaMental.Subrama sub : rama.getSubramas()) {
                hojas.add(new MapaMentalView.Hoja(sub.getTitulo(), sub.getDetalle()));
            }
            ramas.add(new MapaMentalView.Rama(rama.getTitulo(), hojas));
        }
        interactiveView.getMapaMentalView().mostrar(mapa.getTitulo(), ramas);
        mapaMostrado = mapa;
    }

    private void mostrarInfografia(Infografia info) {
        if (info == infografiaMostrada) {
            return;
        }
        List<InfografiaView.Dato> datos = new ArrayList<>();
        for (Infografia.DatoClave dato : info.getDatosClave()) {
            datos.add(new InfografiaView.Dato(dato.getValor(), dato.getEtiqueta()));
        }
        List<InfografiaView.Bloque> bloques = new ArrayList<>();
        for (Infografia.Seccion seccion : info.getSecciones()) {
            bloques.add(new InfografiaView.Bloque(seccion.getTitulo(), seccion.getPuntos()));
        }
        interactiveView.getInfografiaView().mostrar(info.getTitulo(), info.getSubtitulo(), datos, bloques,
                info.getConclusion());
        infografiaMostrada = info;
    }

    private String nombreBaseExportacion() {
        Documento documento = sesion.getDocumento();
        CuadernoEstudio cuaderno = sesion.getCuaderno();
        String base = documento != null ? documento.getNombreBase() : cuaderno != null ? cuaderno.getTitulo() : "documentor";
        return base.replaceAll("[\\\\/:*?\"<>|]+", "_");
    }

    /** Exporta el mapa mental completo a PNG (imagen al doble de resolución). */
    private void exportarMapaMental() {
        if (sesion.getMapaMental() == null || estaGenerando()) {
            return;
        }
        File destino = vista.seleccionarDestinoVisual(nombreBaseExportacion() + "_mapa_mental", false, false);
        if (destino != null) {
            escribirPng(interactiveView.getMapaMentalView().crearImagen(2f), destino, "El mapa mental");
        }
    }

    /** Exporta la infografía a PNG o a HTML imprimible. */
    private void exportarInfografia(boolean htmlPrimero) {
        Infografia info = sesion.getInfografia();
        if (info == null || estaGenerando()) {
            return;
        }
        File destino = vista.seleccionarDestinoVisual(nombreBaseExportacion() + "_infografia", true, htmlPrimero);
        if (destino == null) {
            return;
        }
        if (destino.getName().toLowerCase(java.util.Locale.ROOT).endsWith(".png")) {
            escribirPng(interactiveView.getInfografiaView().crearImagen(2f), destino, "La infografía");
            return;
        }
        final String origen = sesion.getDocumento() != null ? sesion.getDocumento().getNombreArchivo() : "";
        new SwingWorker<Void, Void>() {
            @Override
            protected Void doInBackground() throws IOException {
                exportador.exportarInfografiaHtml(info, destino, origen);
                return null;
            }

            @Override
            protected void done() {
                informarExportacion(this, destino, "La infografía (HTML imprimible)");
            }
        }.execute();
    }

    /** La imagen se dibuja en el EDT; escribir el PNG (lento) va en segundo plano. */
    private void escribirPng(java.awt.image.BufferedImage imagen, File destino, String que) {
        new SwingWorker<Void, Void>() {
            @Override
            protected Void doInBackground() throws IOException {
                if (!javax.imageio.ImageIO.write(imagen, "png", destino)) {
                    throw new IOException("No hay un escritor de PNG disponible.");
                }
                return null;
            }

            @Override
            protected void done() {
                informarExportacion(this, destino, que + " (" + imagen.getWidth() + " × " + imagen.getHeight() + " px)");
            }
        }.execute();
    }

    private void informarExportacion(SwingWorker<Void, Void> tarea, File destino, String que) {
        try {
            tarea.get();
            vista.mostrarInformacion("Exportación completada", que + " se guardó en:\n" + destino.getAbsolutePath());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException ex) {
            vista.mostrarError("Error al exportar", "No se pudo escribir el archivo:\n" + mensajeDe(ex));
        }
    }

    // ================================================================== Escala tipográfica y densidad (DM-95)

    private static final float PASO_ESCALA = 0.1f;

    private void cambiarEscala(float delta) {
        float nueva = Math.max(GestorTema.ESCALA_MINIMA, Math.min(GestorTema.ESCALA_MAXIMA, GestorTema.getEscala() + delta));
        if (Math.abs(nueva - GestorTema.getEscala()) < 0.001f) {
            return;
        }
        vista.aplicarEscala(nueva);
        mapaMostrado = null;
        infografiaMostrada = null;
        if (sesion.getModo() == SesionEstudio.Modo.MAPA_MENTAL || sesion.getModo() == SesionEstudio.Modo.INFOGRAFIA) {
            mostrarVistaSegunModo();
        }
        preferencias.setEscalaFuente(GestorTema.getEscala());
        guardarPreferencias();
        actualizarAjustesVisuales();
        refrescarContextos();
    }

    private void alternarDensidad() {
        GestorTema.setCompacta(!GestorTema.esCompacta());
        interactiveView.aplicarDensidad();
        mapaMostrado = null;
        infografiaMostrada = null;
        panelCuadernos.refrescarFilas();
        refrescarContextos();
        preferencias.setDensidad(GestorTema.esCompacta() ? PreferenciasUsuario.DENSIDAD_COMPACTA
                : PreferenciasUsuario.DENSIDAD_COMODA);
        guardarPreferencias();
        actualizarAjustesVisuales();
        if (sesion.getModo() == SesionEstudio.Modo.MAPA_MENTAL || sesion.getModo() == SesionEstudio.Modo.INFOGRAFIA) {
            mostrarVistaSegunModo();
        }
    }

    private void actualizarAjustesVisuales() {
        float escala = GestorTema.getEscala();
        interactiveView.mostrarAjustes(escala, GestorTema.esCompacta(),
                escala > GestorTema.ESCALA_MINIMA + 0.001f, escala < GestorTema.ESCALA_MAXIMA - 0.001f);
    }

    // ================================================================== Barra de estado (DM-89)

    /** Motor y modelo activo (antes se mostraba en el título de Windows). */
    private void actualizarBarraIA() {
        if (agente.esSimulado()) {
            barraEstado.mostrarIA("Simulador local · sin API key", BarraEstadoView.Estado.ATENCION);
        } else if (ultimoUsoRespaldo) {
            barraEstado.mostrarIA("Simulador local · respaldo (OpenRouter no respondió)", BarraEstadoView.Estado.ATENCION);
        } else {
            String modelo = ultimoMotor != null && ultimoMotor.contains(" · ")
                    ? ultimoMotor.substring(ultimoMotor.indexOf(" · ") + 3) : "modelos gratis (:free)";
            barraEstado.mostrarIA("OpenRouter · " + modelo, BarraEstadoView.Estado.CORRECTO);
        }
    }

    /** Consulta la cuota gratuita del día (GET /key, no gasta peticiones). */
    private void consultarCuota() {
        if (agente.esSimulado()) {
            barraEstado.mostrarCuota(null);
            return;
        }
        final ConfiguracionIA actual = configuracion;
        new SwingWorker<ClienteOpenRouter.InfoClave, Void>() {
            @Override
            protected ClienteOpenRouter.InfoClave doInBackground() {
                return new ClienteOpenRouter(actual).verificarClave();
            }

            @Override
            protected void done() {
                try {
                    ClienteOpenRouter.InfoClave info = get();
                    barraEstado.mostrarCuota(info.limiteHoy >= 0
                            ? "Quedan " + Math.max(0, info.restantesHoy) + " de " + info.limiteHoy + " peticiones hoy"
                            : "Clave válida · cuota sin límite diario informado");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException ex) {
                    barraEstado.mostrarCuota("Cuota no disponible (sin conexión)");
                }
            }
        }.execute();
    }

    private static String textoCortoNube(SincronizadorNube.Estado estado) {
        String hora = new java.text.SimpleDateFormat("HH:mm").format(new java.util.Date());
        switch (estado) {
            case AL_DIA:
                return "Supabase al día · " + hora;
            case SINCRONIZANDO:
                return "Sincronizando con Supabase…";
            case SIN_CONEXION:
                return "Supabase sin conexión · modo local";
            case ERROR:
                return "Error de Supabase (ver Configuración)";
            default:
                return "Nube desactivada · 100 % local";
        }
    }

    private static BarraEstadoView.Estado estadoBarra(SincronizadorNube.Estado estado) {
        switch (estado) {
            case AL_DIA:
                return BarraEstadoView.Estado.CORRECTO;
            case SINCRONIZANDO:
            case SIN_CONEXION:
                return BarraEstadoView.Estado.ATENCION;
            case ERROR:
                return BarraEstadoView.Estado.ERROR;
            default:
                return BarraEstadoView.Estado.INACTIVO;
        }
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
        if (resultado.restaurados > 0) {
            refrescarCuadernos();
        }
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
        barraEstado.mostrarNube(textoCortoNube(estado), estadoBarra(estado));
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
            rutasModificadas.remove(sesion.getContextos().get(indice).getArchivo().getAbsolutePath());
            sesion.quitarContexto(indice);
        } else {
            sesion.quitarContextoFaltante(indice - disponibles);
        }
        refrescarContextos();
        registrarCambio();
    }

    /** Lista los PDF disponibles y, al final, los que ya no se encuentran en su ruta original. */
    private void refrescarContextos() {
        List<DocumentView.FilaContexto> filas = new ArrayList<>();
        for (ArchivoContexto c : sesion.getContextos()) {
            boolean modificado = rutasModificadas.contains(c.getArchivo().getAbsolutePath());
            filas.add(new DocumentView.FilaContexto(c.getNombre(), c.getDescripcion(),
                    modificado ? DocumentView.Alerta.MODIFICADO : DocumentView.Alerta.NINGUNA));
        }
        for (ReferenciaContexto faltante : sesion.getContextosFaltantes()) {
            filas.add(new DocumentView.FilaContexto(faltante.getNombre(), faltante.getRuta(),
                    DocumentView.Alerta.NO_ENCONTRADO));
        }
        documentView.mostrarContextos(filas);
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
                    ultimoUsoRespaldo = resultado.usoRespaldo;
                    if (!motor.esSimulado()) {
                        consultarCuota();
                    }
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
                actualizarBarraIA();
                if (aviso != null) {
                    vista.mostrarAdvertencia("Aviso de la IA", aviso);
                }
            }
        };
        iniciarTarea(tarea);
    }

    /** Guarda en la sesión el contenido que devolvió el agente. */
    private void aplicarResultado(AgenteEstudio.Resultado resultado) {
        herramientaActiva = resultado.tipo;
        if (resultado.tipo == TipoMaterial.EXAMEN) {
            examenEnResultado = false;
        }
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
            examenEnResultado = true;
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
        examenEnResultado = false;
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
        if (tipo == TipoMaterial.MAPA_MENTAL) {
            exportarMapaMental();
            return;
        }
        if (tipo == TipoMaterial.INFOGRAFIA) {
            exportarInfografia(false);
            return;
        }
        Documento documento = sesion.getDocumento() != null ? sesion.getDocumento()
                : new Documento("contexto_pdf.txt", "", null);   // material generado solo con PDF de contexto
        if (tipo == null) {
            vista.mostrarAdvertencia("Nada que exportar", "Abre una pestaña con material generado (flashcards, examen, "
                    + "mapa mental o infografía).");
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
        ultimoUsoRespaldo = false;
        crearSincronizador();
        actualizarEstadoIA();
        actualizarEstadoNube(null);
        consultarCuota();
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
        actualizarBarraIA();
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

    /** Muestra la tarjeta que corresponde al estado del Modelo y a la pestaña activa. */
    private void mostrarVistaSegunModo() {
        switch (sesion.getModo()) {
            case FLASHCARDS:
                herramientaActiva = TipoMaterial.FLASHCARDS;
                mostrarFlashcardActual();
                interactiveView.mostrarFlashcards();
                flashcardView.solicitarFoco();
                break;
            case EXAMEN:
                herramientaActiva = TipoMaterial.EXAMEN;
                mostrarPreguntaActual();
                interactiveView.mostrarExamen();
                break;
            case RESULTADO:
                herramientaActiva = TipoMaterial.EXAMEN;
                interactiveView.mostrarResultado(sesion.contarAciertos(), sesion.getTotalPreguntas(),
                        sesion.contarSinResponder());
                break;
            case MAPA_MENTAL:
                herramientaActiva = TipoMaterial.MAPA_MENTAL;
                mostrarMapaMental(sesion.getMapaMental());
                interactiveView.mostrarMapaMental();
                break;
            case INFOGRAFIA:
                herramientaActiva = TipoMaterial.INFOGRAFIA;
                mostrarInfografia(sesion.getInfografia());
                interactiveView.mostrarInfografia();
                break;
            case VACIO:
            default:
                if (sesion.tieneFuenteDeGeneracion() || hayMaterial()) {
                    interactiveView.mostrarHerramientaVacia(herramientaDe(herramientaActiva),
                            sesion.tieneFuenteDeGeneracion());
                } else {
                    interactiveView.marcarPestana(herramientaDe(herramientaActiva));
                    interactiveView.mostrarVacio();
                }
        }
        actualizarEstadoControles();
    }

    private boolean hayMaterial() {
        return sesion.getTotalFlashcards() > 0 || sesion.getTotalPreguntas() > 0 || sesion.getMapaMental() != null
                || sesion.getInfografia() != null;
    }

    private void actualizarEstadoControles() {
        boolean generando = estaGenerando();
        boolean hayTexto = sesion.tieneDocumento();
        String seleccion = documentView.getTextoSeleccionado();
        boolean haySeleccion = seleccion != null && !seleccion.trim().isEmpty();

        headerView.getBtnAbrirDocumento().setEnabled(!generando);
        headerView.getBtnExportar().setEnabled(!generando && sesion.getMaterialExportable() != null);
        documentView.habilitarAgregarContexto(!generando, sesion.getContextos().size());
        documentView.habilitarGeneracionSeleccion(hayTexto && haySeleccion && !generando && !documentView.estaEditando());
        documentView.getBtnEditarTexto().setEnabled(!generando);
        interactiveView.habilitarPestanas(!generando);
        interactiveView.getBtnGenerarHerramienta().setEnabled(!generando && sesion.tieneFuenteDeGeneracion());
        panelCuadernos.setHabilitado(!generando);
    }

    private static String mensajeDe(ExecutionException ex) {
        Throwable causa = ex.getCause() != null ? ex.getCause() : ex;
        return causa.getMessage() != null ? causa.getMessage() : causa.getClass().getSimpleName();
    }
}
