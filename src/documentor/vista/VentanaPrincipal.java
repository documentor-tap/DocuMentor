package documentor.vista;

import static documentor.vista.GestorTema.conFondo;

import documentor.vista.componentes.DivisorModerno;
import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import java.awt.AlphaComposite;
import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.Desktop;
import java.awt.Dimension;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.event.ActionEvent;
import java.awt.event.ComponentAdapter;
import java.awt.event.ComponentEvent;
import java.awt.event.KeyEvent;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.io.File;
import java.net.URI;
import java.util.Arrays;
import java.util.Locale;
import javax.swing.AbstractAction;
import javax.swing.JComponent;
import javax.swing.JFileChooser;
import javax.swing.JFrame;
import javax.swing.JLayeredPane;
import javax.swing.JOptionPane;
import javax.swing.JPanel;
import javax.swing.JSplitPane;
import javax.swing.KeyStroke;
import javax.swing.Timer;
import javax.swing.filechooser.FileFilter;
import javax.swing.filechooser.FileNameExtensionFilter;
import javax.swing.plaf.basic.BasicSplitPaneUI;

/**
 * Ventana principal (Sprint 5 · v1.2, estilo NotebookLM). Título fijo «DocuMentor v1.2»; el
 * estado de la IA y de la nube va en {@link BarraEstadoView}. Tres columnas colapsables:
 * <ol>
 *   <li>{@link PanelCuadernos}: cuadernos, búsqueda y menú renombrar/eliminar;</li>
 *   <li>{@link DocumentView} como «Fuentes»: texto y PDF de contexto;</li>
 *   <li>{@link InteractiveView}: pestañas Flashcards, Examen, Mapa mental e Infografía.</li>
 * </ol>
 * No contiene lógica de negocio.
 *
 * <p>Tarea DM-87 · área asignada: Ricardo Ambriz Ríos (RA).</p>
 *
 * @author Ángel Ismael Rivera García (rediseño v1.2)
 */
public class VentanaPrincipal extends JFrame {

    private static final long serialVersionUID = 1L;
    /** Título fijo de la ventana (v1.2): el estado ya no se muestra aquí. */
    public static final String TITULO = "DocuMentor v1.2";
    private static final double PROPORCION_FUENTES = 0.42;
    private static final int PASO_ANIMACION_MS = 12;

    private final HeaderView pnlBarraSuperior;
    private final PanelCuadernos pnlCuadernos;
    private final DocumentView pnlIzquierdo;
    private final InteractiveView pnlDerecho;
    private final BarraEstadoView pnlBarraEstado;
    private final JSplitPane pnlDivisorExterno;   // cuadernos | (fuentes | resultados)
    private final JSplitPane pnlDivisor;          // fuentes | resultados
    private final PanelConfiguracion pnlConfiguracion;
    private final VeloOscuro pnlVelo;

    private boolean divisoresInicializados;
    private int ultimaPosicionCuadernos = PanelCuadernos.ANCHO_PREFERIDO;
    private int ultimaPosicionDivisor = -1;

    private boolean configuracionAbierta;
    private float progresoConfiguracion;   // 0 = oculto, 1 = visible
    private Timer animacionConfiguracion;

    public VentanaPrincipal() {
        super(TITULO);
        setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        setIconImages(Arrays.asList(
                new IconoVectorial(Tipo.LIBROS, 16).comoImagen(),
                new IconoVectorial(Tipo.LIBROS, 32).comoImagen(),
                new IconoVectorial(Tipo.LIBROS, 64).comoImagen()));
        GestorTema.configurarTooltips();

        pnlBarraSuperior = new HeaderView();
        pnlCuadernos = new PanelCuadernos();
        pnlIzquierdo = new DocumentView();
        pnlDerecho = new InteractiveView();
        pnlBarraEstado = new BarraEstadoView();

        // ---------- Fuentes | resultados (arrastrable, doble clic = ampliar)
        pnlCuadernos.setMinimumSize(new Dimension(0, 0));
        pnlIzquierdo.setMinimumSize(new Dimension(0, 0));
        pnlDerecho.setMinimumSize(new Dimension(420, 0));
        pnlDivisor = crearDivisor(pnlIzquierdo, pnlDerecho, PROPORCION_FUENTES);
        pnlDivisorExterno = crearDivisor(pnlCuadernos, pnlDivisor, 0);
        alDobleClicEnDivisor(pnlDivisor, this::alternarFuentes);
        alDobleClicEnDivisor(pnlDivisorExterno, this::alternarCuadernos);
        pnlDivisor.addPropertyChangeListener(JSplitPane.DIVIDER_LOCATION_PROPERTY,
                e -> pnlBarraSuperior.actualizarBotonAmpliar(isResultadosAmpliados()));
        pnlDivisorExterno.addPropertyChangeListener(JSplitPane.DIVIDER_LOCATION_PROPERTY, e -> {
            pnlBarraSuperior.actualizarBotonCuadernos(isCuadernosVisibles());
            pnlBarraSuperior.actualizarBotonAmpliar(isResultadosAmpliados());
        });
        pnlDivisorExterno.addComponentListener(new ComponentAdapter() {
            @Override
            public void componentResized(ComponentEvent e) {
                if (!divisoresInicializados && pnlDivisorExterno.getWidth() > 0) {
                    divisoresInicializados = true;
                    pnlDivisorExterno.setDividerLocation(PanelCuadernos.ANCHO_PREFERIDO);
                    int anchoInterno = pnlDivisorExterno.getWidth() - PanelCuadernos.ANCHO_PREFERIDO;
                    pnlDivisor.setDividerLocation((int) (anchoInterno * PROPORCION_FUENTES));
                }
            }
        });

        JPanel pnlRaiz = conFondo(new JPanel(new BorderLayout()), p -> p.fondo);
        pnlRaiz.add(pnlBarraSuperior, BorderLayout.NORTH);
        pnlRaiz.add(pnlDivisorExterno, BorderLayout.CENTER);
        pnlRaiz.add(pnlBarraEstado, BorderLayout.SOUTH);
        setContentPane(pnlRaiz);

        // ---------- Menú lateral de configuración (capa superior, se desliza desde la derecha)
        pnlConfiguracion = new PanelConfiguracion();
        pnlConfiguracion.actualizarTema(GestorTema.esOscuro());
        pnlVelo = new VeloOscuro();
        pnlVelo.addMouseListener(new MouseAdapter() {
            @Override
            public void mousePressed(MouseEvent e) {
                cerrarConfiguracion();
            }
        });
        getLayeredPane().add(pnlVelo, JLayeredPane.PALETTE_LAYER);
        getLayeredPane().add(pnlConfiguracion, JLayeredPane.MODAL_LAYER);
        pnlVelo.setVisible(false);
        pnlConfiguracion.setVisible(false);
        addComponentListener(new ComponentAdapter() {
            @Override
            public void componentResized(ComponentEvent e) {
                posicionarConfiguracion();
            }
        });
        getRootPane().getInputMap(JComponent.WHEN_IN_FOCUSED_WINDOW)
                .put(KeyStroke.getKeyStroke(KeyEvent.VK_ESCAPE, 0), "cerrarConfiguracion");
        getRootPane().getActionMap().put("cerrarConfiguracion", new AbstractAction() {
            private static final long serialVersionUID = 1L;

            @Override
            public void actionPerformed(ActionEvent e) {
                cerrarConfiguracion();
            }
        });
        pnlConfiguracion.getBtnCerrarConfiguracion().addActionListener(e -> cerrarConfiguracion());

        setMinimumSize(new Dimension(1180, 720));
        setSize(1500, 880);
        setLocationRelativeTo(null);
    }

    private static JSplitPane crearDivisor(JComponent izquierda, JComponent derecha, double peso) {
        JSplitPane divisor = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT, izquierda, derecha);
        divisor.setUI(new DivisorModerno());
        divisor.setBorder(null);
        divisor.setDividerSize(8);
        divisor.setContinuousLayout(true);
        divisor.setResizeWeight(peso);
        conFondo(divisor, p -> p.fondo);
        return divisor;
    }

    private static void alDobleClicEnDivisor(JSplitPane divisor, Runnable accion) {
        java.awt.Component barra = ((BasicSplitPaneUI) divisor.getUI()).getDivider();
        barra.addMouseListener(new MouseAdapter() {
            @Override
            public void mouseClicked(MouseEvent e) {
                if (e.getClickCount() == 2) {
                    accion.run();
                }
            }
        });
    }

    /** Escala tipográfica en caliente para toda la ventana (DM-95). */
    public void aplicarEscala(float escala) {
        GestorTema.setEscala(escala, getRootPane());
        pnlCuadernos.refrescarFilas();
        pnlBarraSuperior.revalidate();
    }

    /** Recolorea toda la ventana (incluido el menú lateral) con la paleta activa. */
    public void aplicarTema() {
        GestorTema.configurarTooltips();
        GestorTema.aplicarTema(getRootPane());
        GestorTema.aplicarTema(pnlConfiguracion);
        pnlConfiguracion.actualizarTema(GestorTema.esOscuro());
        repaint();
    }

    // ------------------------------------------------------------------ Columnas colapsables

    public boolean isCuadernosVisibles() {
        return !divisoresInicializados || pnlDivisorExterno.getDividerLocation() > 5;
    }

    public boolean isFuentesVisibles() {
        return !divisoresInicializados || pnlDivisor.getDividerLocation() > 5;
    }

    /** Resultados ampliados = cuadernos y fuentes ocultos. */
    public boolean isResultadosAmpliados() {
        return divisoresInicializados && !isCuadernosVisibles() && !isFuentesVisibles();
    }

    public void alternarCuadernos() {
        if (isCuadernosVisibles()) {
            ultimaPosicionCuadernos = pnlDivisorExterno.getDividerLocation();
            pnlDivisorExterno.setDividerLocation(0);
        } else {
            pnlDivisorExterno.setDividerLocation(Math.max(PanelCuadernos.ANCHO_PREFERIDO - 40, ultimaPosicionCuadernos));
        }
    }

    public void alternarFuentes() {
        if (isFuentesVisibles()) {
            ultimaPosicionDivisor = pnlDivisor.getDividerLocation();
            pnlDivisor.setDividerLocation(0);
        } else if (ultimaPosicionDivisor > 5) {
            pnlDivisor.setDividerLocation(ultimaPosicionDivisor);
        } else {
            pnlDivisor.setDividerLocation(PROPORCION_FUENTES);
        }
    }

    /** Oculta (o vuelve a mostrar) cuadernos y fuentes para que los resultados ocupen la ventana. */
    public void alternarAmpliacionResultados() {
        boolean ampliar = !isResultadosAmpliados();
        if (ampliar) {
            if (isCuadernosVisibles()) {
                alternarCuadernos();
            }
            if (isFuentesVisibles()) {
                alternarFuentes();
            }
        } else {
            if (!isCuadernosVisibles()) {
                alternarCuadernos();
            }
            if (!isFuentesVisibles()) {
                alternarFuentes();
            }
        }
        pnlBarraSuperior.actualizarBotonAmpliar(isResultadosAmpliados());
    }

    // ------------------------------------------------------------------ Menú de configuración

    public boolean isConfiguracionAbierta() {
        return configuracionAbierta;
    }

    public void alternarConfiguracion() {
        if (configuracionAbierta) {
            cerrarConfiguracion();
        } else {
            abrirConfiguracion();
        }
    }

    public void abrirConfiguracion() {
        if (!configuracionAbierta) {
            configuracionAbierta = true;
            pnlConfiguracion.mostrarResultadoClave("", PanelConfiguracion.TipoMensaje.INFORMACION);
            animarConfiguracion();
        }
    }

    public void cerrarConfiguracion() {
        if (configuracionAbierta) {
            configuracionAbierta = false;
            animarConfiguracion();
        }
    }

    private void animarConfiguracion() {
        if (animacionConfiguracion != null) {
            animacionConfiguracion.stop();
        }
        pnlVelo.setVisible(true);
        pnlConfiguracion.setVisible(true);
        animacionConfiguracion = new Timer(PASO_ANIMACION_MS, e -> {
            float objetivo = configuracionAbierta ? 1f : 0f;
            progresoConfiguracion += (objetivo - progresoConfiguracion) * 0.28f;
            if (Math.abs(objetivo - progresoConfiguracion) < 0.01f) {
                progresoConfiguracion = objetivo;
                ((Timer) e.getSource()).stop();
                if (!configuracionAbierta) {
                    pnlVelo.setVisible(false);
                    pnlConfiguracion.setVisible(false);
                } else {
                    pnlConfiguracion.enfocarCampoClave();
                }
            }
            posicionarConfiguracion();
        });
        animacionConfiguracion.start();
    }

    private void posicionarConfiguracion() {
        int ancho = getLayeredPane().getWidth();
        int alto = getLayeredPane().getHeight();
        int arriba = pnlBarraSuperior.getHeight();
        int abajo = pnlBarraEstado.getHeight();
        int anchoPanel = Math.min(PanelConfiguracion.ANCHO, ancho);
        int x = ancho - Math.round(anchoPanel * progresoConfiguracion);
        pnlConfiguracion.setBounds(x, arriba, anchoPanel, Math.max(0, alto - arriba - abajo));
        pnlConfiguracion.revalidate();
        pnlVelo.setBounds(0, arriba, ancho, Math.max(0, alto - arriba - abajo));
        pnlVelo.setOpacidad(0.45f * progresoConfiguracion);
    }

    public PanelConfiguracion getPanelConfiguracion() {
        return pnlConfiguracion;
    }

    /** Capa semitransparente detrás del menú; un clic sobre ella lo cierra. */
    private static final class VeloOscuro extends JComponent {
        private static final long serialVersionUID = 1L;
        private float opacidad;

        void setOpacidad(float opacidad) {
            this.opacidad = opacidad;
            repaint();
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, Math.max(0f, Math.min(1f, opacidad))));
            g2.setColor(Color.BLACK);
            g2.fillRect(0, 0, getWidth(), getHeight());
            g2.dispose();
        }
    }

    // ------------------------------------------------------------------ Selectores de archivo

    public File seleccionarDocumento() {
        JFileChooser selector = new JFileChooser();
        selector.setDialogTitle("Abrir documento de estudio");
        selector.setAcceptAllFileFilterUsed(false);
        selector.addChoosableFileFilter(new FileNameExtensionFilter("Documentos (*.txt, *.pdf)", "txt", "pdf"));
        selector.addChoosableFileFilter(new FileNameExtensionFilter("Texto plano (*.txt)", "txt"));
        selector.addChoosableFileFilter(new FileNameExtensionFilter("PDF (*.pdf)", "pdf"));
        selector.setFileFilter(selector.getChoosableFileFilters()[0]);
        return selector.showOpenDialog(this) == JFileChooser.APPROVE_OPTION ? selector.getSelectedFile() : null;
    }

    /** HU-18: selector de PDF de contexto (solo .pdf, selección múltiple). */
    public java.util.List<File> seleccionarPdfsContexto() {
        JFileChooser selector = new JFileChooser();
        selector.setDialogTitle("Agregar PDF de contexto");
        selector.setMultiSelectionEnabled(true);
        selector.setAcceptAllFileFilterUsed(false);
        selector.setFileFilter(new FileNameExtensionFilter("Documentos PDF (*.pdf)", "pdf"));
        if (selector.showOpenDialog(this) != JFileChooser.APPROVE_OPTION) {
            return java.util.Collections.emptyList();
        }
        return Arrays.asList(selector.getSelectedFiles());
    }

    /** Pide destino de exportación y garantiza la extensión .txt o .csv según el filtro elegido. */
    public File seleccionarDestinoExportacion(String nombreSugerido) {
        JFileChooser selector = new JFileChooser();
        selector.setDialogTitle("Exportar material");
        selector.setAcceptAllFileFilterUsed(false);
        FileNameExtensionFilter filtroTxt = new FileNameExtensionFilter("Texto (*.txt)", "txt");
        FileNameExtensionFilter filtroCsv = new FileNameExtensionFilter("CSV para Excel / Anki (*.csv)", "csv");
        selector.addChoosableFileFilter(filtroTxt);
        selector.addChoosableFileFilter(filtroCsv);
        selector.setFileFilter(filtroTxt);
        selector.setSelectedFile(new File(nombreSugerido + ".txt"));
        selector.addPropertyChangeListener(JFileChooser.FILE_FILTER_CHANGED_PROPERTY, e -> {
            FileFilter filtro = (FileFilter) e.getNewValue();
            String extension = filtro == filtroCsv ? ".csv" : ".txt";
            selector.setSelectedFile(new File(nombreSugerido + extension));
        });

        if (selector.showSaveDialog(this) != JFileChooser.APPROVE_OPTION) {
            return null;
        }
        File destino = selector.getSelectedFile();
        String nombre = destino.getName().toLowerCase(Locale.ROOT);
        if (!nombre.endsWith(".txt") && !nombre.endsWith(".csv")) {
            String extension = selector.getFileFilter() == filtroCsv ? ".csv" : ".txt";
            destino = new File(destino.getParentFile(), destino.getName() + extension);
        }
        if (destino.exists() && !confirmar("El archivo «" + destino.getName() + "» ya existe. ¿Deseas reemplazarlo?",
                "Confirmar sobrescritura")) {
            return null;
        }
        return destino;
    }

    /**
     * Destino para exportar el mapa mental (PNG) o la infografía (PNG o HTML). Garantiza la
     * extensión según el filtro elegido y pide confirmación si el archivo ya existe.
     */
    public File seleccionarDestinoVisual(String nombreSugerido, boolean permitirHtml, boolean htmlPrimero) {
        JFileChooser selector = new JFileChooser();
        selector.setDialogTitle(permitirHtml ? "Exportar infografía" : "Exportar mapa mental");
        selector.setAcceptAllFileFilterUsed(false);
        FileNameExtensionFilter filtroPng = new FileNameExtensionFilter("Imagen PNG (*.png)", "png");
        FileNameExtensionFilter filtroHtml = new FileNameExtensionFilter("Página HTML imprimible (*.html)", "html");
        selector.addChoosableFileFilter(filtroPng);
        if (permitirHtml) {
            selector.addChoosableFileFilter(filtroHtml);
        }
        boolean html = permitirHtml && htmlPrimero;
        selector.setFileFilter(html ? filtroHtml : filtroPng);
        selector.setSelectedFile(new File(nombreSugerido + (html ? ".html" : ".png")));
        selector.addPropertyChangeListener(JFileChooser.FILE_FILTER_CHANGED_PROPERTY, e ->
                selector.setSelectedFile(new File(nombreSugerido + (e.getNewValue() == filtroHtml ? ".html" : ".png"))));
        if (selector.showSaveDialog(this) != JFileChooser.APPROVE_OPTION) {
            return null;
        }
        File destino = selector.getSelectedFile();
        String nombre = destino.getName().toLowerCase(Locale.ROOT);
        if (!nombre.endsWith(".png") && !nombre.endsWith(".html") && !nombre.endsWith(".htm")) {
            destino = new File(destino.getParentFile(), destino.getName()
                    + (selector.getFileFilter() == filtroHtml ? ".html" : ".png"));
        }
        if (destino.exists() && !confirmar("El archivo «" + destino.getName() + "» ya existe. ¿Deseas reemplazarlo?",
                "Confirmar sobrescritura")) {
            return null;
        }
        return destino;
    }

    // ------------------------------------------------------------------ Mensajes y diálogos

    /** Mini menú de cantidad. @return la cantidad elegida o {@code null} si se canceló. */
    public Integer pedirCantidad(String sustantivo, int maximo, int predeterminado, String detalle) {
        return DialogoCantidad.preguntar(this, sustantivo, maximo, predeterminado, detalle);
    }

    /** Pide un texto (p. ej. el nuevo título de un cuaderno). @return {@code null} si se canceló. */
    public String pedirTexto(String titulo, String mensaje, String inicial) {
        Object respuesta = JOptionPane.showInputDialog(this, mensaje, titulo, JOptionPane.PLAIN_MESSAGE, null, null,
                inicial);
        return respuesta == null ? null : respuesta.toString();
    }

    /** Selector para volver a ubicar un PDF de contexto que se movió (DM-90). */
    public File seleccionarPdfMovido(String nombre) {
        JFileChooser selector = new JFileChooser();
        selector.setDialogTitle("¿Dónde está ahora «" + nombre + "»?");
        selector.setAcceptAllFileFilterUsed(false);
        selector.setFileFilter(new FileNameExtensionFilter("Documentos PDF (*.pdf)", "pdf"));
        selector.setSelectedFile(new File(nombre));
        return selector.showOpenDialog(this) == JFileChooser.APPROVE_OPTION ? selector.getSelectedFile() : null;
    }

    /** Abre una página en el navegador. @return {@code false} si el sistema no lo permite. */
    public boolean abrirEnNavegador(String url) {
        try {
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                Desktop.getDesktop().browse(new URI(url));
                return true;
            }
        } catch (Exception e) {
            // se informa con el valor de retorno
        }
        return false;
    }

    public void mostrarError(String titulo, String mensaje) {
        JOptionPane.showMessageDialog(this, mensaje, titulo, JOptionPane.ERROR_MESSAGE);
    }

    public void mostrarAdvertencia(String titulo, String mensaje) {
        JOptionPane.showMessageDialog(this, mensaje, titulo, JOptionPane.WARNING_MESSAGE);
    }

    public void mostrarInformacion(String titulo, String mensaje) {
        JOptionPane.showMessageDialog(this, mensaje, titulo, JOptionPane.INFORMATION_MESSAGE);
    }

    public boolean confirmar(String mensaje, String titulo) {
        return JOptionPane.showConfirmDialog(this, mensaje, titulo, JOptionPane.YES_NO_OPTION,
                JOptionPane.QUESTION_MESSAGE) == JOptionPane.YES_OPTION;
    }

    // ------------------------------------------------------------------ Acceso a subvistas

    public HeaderView getHeaderView() {
        return pnlBarraSuperior;
    }

    public DocumentView getDocumentView() {
        return pnlIzquierdo;
    }

    public InteractiveView getInteractiveView() {
        return pnlDerecho;
    }

    public PanelCuadernos getPanelCuadernos() {
        return pnlCuadernos;
    }

    public BarraEstadoView getBarraEstado() {
        return pnlBarraEstado;
    }
}
