package documentor.vista;

import static documentor.vista.GestorTema.conFondo;
import static documentor.vista.GestorTema.conTexto;

import documentor.vista.componentes.BotonEstilizado;
import documentor.vista.componentes.BotonEstilizado.Variante;
import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import documentor.vista.componentes.PanelRedondeado;
import documentor.vista.componentes.ScrollBarModerno;
import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.Insets;
import java.util.List;
import java.util.function.Function;
import java.util.function.IntConsumer;
import javax.swing.BorderFactory;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JLabel;
import javax.swing.JMenuItem;
import javax.swing.JPanel;
import javax.swing.JPopupMenu;
import javax.swing.JScrollPane;
import javax.swing.JTextArea;
import javax.swing.border.EmptyBorder;
import javax.swing.plaf.basic.BasicMenuItemUI;

/**
 * Columna central «Fuentes» (Sprint 5 · v1.2): editor/visor del texto del cuaderno con zoom,
 * tarjetas de los PDF de contexto (con alerta si el archivo se movió o cambió en disco) y el
 * menú «Generar desde selección» para las cuatro herramientas.
 *
 * <p>Tarea DM-90 · área asignada: Carlos Emiliano Salazar Alanis (CS).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class DocumentView extends JPanel {

    private static final long serialVersionUID = 1L;
    private static final String TEXTO_SIN_DOCUMENTO = "Ningún documento cargado";
    private static final String PLACEHOLDER = "Abre un documento .txt o .pdf, o pulsa «Editar» para escribir tus notas.";

    /** Situación de un PDF de contexto en disco. */
    public enum Alerta { NINGUNA, MODIFICADO, NO_ENCONTRADO }

    /** Datos de una tarjeta de PDF de contexto (la Vista no conoce el Modelo). */
    public static final class FilaContexto {
        public final String nombre;
        public final String detalle;
        public final Alerta alerta;

        public FilaContexto(String nombre, String detalle, Alerta alerta) {
            this.nombre = nombre;
            this.detalle = detalle;
            this.alerta = alerta == null ? Alerta.NINGUNA : alerta;
        }
    }

    private final JLabel lblNombreArchivo;
    private final JLabel lblTamanoFuente;
    private final BotonEstilizado btnZoomOut;
    private final BotonEstilizado btnZoomIn;
    private final BotonEstilizado btnEditarTexto;
    private final JTextArea txtContenidoPDF;
    private final JScrollPane scrContenido;
    private final PanelRedondeado pnlMarcoTexto;
    private final BotonEstilizado btnGenerarSeleccion;
    private final JPopupMenu popGeneracionSeleccion;
    private final JMenuItem mniFlashcardsSeleccion;
    private final JMenuItem mniExamenSeleccion;
    private final JMenuItem mniMapaSeleccion;
    private final JMenuItem mniInfografiaSeleccion;

    // HU-18: PDF de contexto
    private final JLabel lblContexto;
    private final BotonEstilizado btnAgregarContexto;
    private final JPanel pnlListaContexto;
    private IntConsumer accionQuitarContexto = i -> { };
    private IntConsumer accionUbicarContexto = i -> { };
    private boolean editando;

    public DocumentView() {
        super(new BorderLayout(0, 12));
        conFondo(this, p -> p.superficie);
        setBorder(new EmptyBorder(16, 20, 16, 20));

        // ---------- Cabecera: «Fuentes», documento, editar y zoom
        JLabel lblSeccion = conTexto(new JLabel("FUENTES"), p -> p.textoSecundario);
        lblSeccion.setFont(GestorTema.fuente(Font.BOLD, 11.5f));
        lblNombreArchivo = conTexto(new JLabel(TEXTO_SIN_DOCUMENTO, new IconoVectorial(Tipo.DOCUMENTO, 18), JLabel.LEFT),
                p -> p.texto);
        lblNombreArchivo.setFont(GestorTema.fuente(Font.BOLD, 15f));
        lblNombreArchivo.setIconTextGap(8);

        btnEditarTexto = new BotonEstilizado("Editar", new IconoVectorial(Tipo.LAPIZ, 15), Variante.FANTASMA);
        btnEditarTexto.setToolTipText("Escribir o corregir el texto del cuaderno (Listo = guardar)");
        btnZoomOut = new BotonEstilizado("", new IconoVectorial(Tipo.ZOOM_MENOS, 16), Variante.FANTASMA);
        btnZoomOut.setToolTipText("Reducir texto (−2 pt)");
        btnZoomIn = new BotonEstilizado("", new IconoVectorial(Tipo.ZOOM_MAS, 16), Variante.FANTASMA);
        btnZoomIn.setToolTipText("Ampliar texto (+2 pt)");
        lblTamanoFuente = conTexto(new JLabel("16 pt"), p -> p.textoSecundario);
        lblTamanoFuente.setFont(GestorTema.fuente(Font.PLAIN, 12f));
        lblTamanoFuente.setToolTipText("Tamaño actual del texto del documento");

        JPanel pnlHerramientas = new JPanel(new FlowLayout(FlowLayout.RIGHT, 2, 0));
        pnlHerramientas.setOpaque(false);
        pnlHerramientas.add(btnEditarTexto);
        pnlHerramientas.add(Box.createHorizontalStrut(4));
        pnlHerramientas.add(btnZoomOut);
        pnlHerramientas.add(lblTamanoFuente);
        pnlHerramientas.add(btnZoomIn);

        JPanel pnlFilaSuperior = new JPanel(new BorderLayout(8, 0));
        pnlFilaSuperior.setOpaque(false);
        pnlFilaSuperior.add(lblSeccion, BorderLayout.WEST);
        pnlFilaSuperior.add(pnlHerramientas, BorderLayout.EAST);
        JPanel pnlCabecera = new JPanel(new BorderLayout(0, 2));
        pnlCabecera.setOpaque(false);
        pnlCabecera.add(pnlFilaSuperior, BorderLayout.NORTH);
        pnlCabecera.add(lblNombreArchivo, BorderLayout.CENTER);

        // ---------- Cuerpo: editor/visor
        txtContenidoPDF = new JTextArea() {
            private static final long serialVersionUID = 1L;

            @Override
            protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                if (getText().isEmpty()) {
                    Graphics2D g2 = (Graphics2D) g.create();
                    GestorTema.prepararGraficos(g2);
                    g2.setColor(GestorTema.actual().textoSecundario);
                    g2.setFont(getFont().deriveFont(Font.ITALIC));
                    FontMetrics fm = g2.getFontMetrics();
                    Insets ins = getInsets();
                    g2.drawString(PLACEHOLDER, ins.left, ins.top + fm.getAscent());
                    g2.dispose();
                }
            }
        };
        conFondo(txtContenidoPDF, p -> p.fondo);
        conTexto(txtContenidoPDF, p -> p.texto);
        txtContenidoPDF.setEditable(false);
        txtContenidoPDF.setLineWrap(true);
        txtContenidoPDF.setWrapStyleWord(true);
        txtContenidoPDF.setFont(GestorTema.fuente(Font.PLAIN, 16f));
        txtContenidoPDF.putClientProperty(GestorTema.PROP_SIN_ESCALA, Boolean.TRUE);   // tiene su propio zoom
        txtContenidoPDF.setBorder(new EmptyBorder(14, 16, 14, 16));
        txtContenidoPDF.getCaret().setVisible(false);
        txtContenidoPDF.setToolTipText("Texto del cuaderno. Resalta un fragmento para generar material solo con él");
        GestorTema.aplicarTema(txtContenidoPDF);

        scrContenido = conFondo(new JScrollPane(txtContenidoPDF), p -> p.fondo);
        scrContenido.setBorder(BorderFactory.createEmptyBorder());
        scrContenido.setViewportBorder(null);
        scrContenido.setHorizontalScrollBarPolicy(JScrollPane.HORIZONTAL_SCROLLBAR_NEVER);
        ScrollBarModerno.aplicar(scrContenido);

        pnlMarcoTexto = new PanelRedondeado(new BorderLayout(), 12, p -> p.fondo, p -> p.borde);
        pnlMarcoTexto.setBorder(new EmptyBorder(4, 4, 4, 4));
        pnlMarcoTexto.add(scrContenido, BorderLayout.CENTER);

        // ---------- Generar desde selección (cuatro herramientas)
        btnGenerarSeleccion = new BotonEstilizado("Generar desde selección", new IconoVectorial(Tipo.SELECCION, 16),
                Variante.SECUNDARIO);
        btnGenerarSeleccion.setToolTipText("Resalta un fragmento del texto y genera material solo con él");
        popGeneracionSeleccion = new JPopupMenu();
        mniFlashcardsSeleccion = crearItemMenu("Flashcards del fragmento", Tipo.RAYO);
        mniExamenSeleccion = crearItemMenu("Examen del fragmento", Tipo.DOCUMENTO);
        mniMapaSeleccion = crearItemMenu("Mapa mental del fragmento", Tipo.MAPA);
        mniInfografiaSeleccion = crearItemMenu("Infografía del fragmento", Tipo.GRAFICA);
        popGeneracionSeleccion.add(mniFlashcardsSeleccion);
        popGeneracionSeleccion.add(mniExamenSeleccion);
        popGeneracionSeleccion.add(mniMapaSeleccion);
        popGeneracionSeleccion.add(mniInfografiaSeleccion);

        // ---------- HU-18: PDF de contexto
        lblContexto = conTexto(new JLabel(), p -> p.texto);
        lblContexto.setFont(GestorTema.fuente(Font.BOLD, 13f));
        lblContexto.setToolTipText("PDF originales que la IA usa como contexto, además del texto del cuaderno");
        btnAgregarContexto = new BotonEstilizado("Agregar PDF", new IconoVectorial(Tipo.CLIP, 15), Variante.FANTASMA);
        btnAgregarContexto.setToolTipText("Adjuntar uno o varios PDF completos (máx. "
                + documentor.modelo.ArchivoContexto.MAXIMO_ARCHIVOS + ", 10 MB c/u). La IA en línea los lee "
                + "tal cual, aunque el texto no se vea aquí");
        JPanel pnlEncabezadoContexto = new JPanel(new BorderLayout(8, 0));
        pnlEncabezadoContexto.setOpaque(false);
        pnlEncabezadoContexto.add(lblContexto, BorderLayout.CENTER);
        pnlEncabezadoContexto.add(btnAgregarContexto, BorderLayout.EAST);

        pnlListaContexto = new JPanel();
        pnlListaContexto.setOpaque(false);
        pnlListaContexto.setLayout(new BoxLayout(pnlListaContexto, BoxLayout.Y_AXIS));

        JPanel pnlContexto = new JPanel(new BorderLayout(0, 6));
        pnlContexto.setOpaque(false);
        pnlContexto.setBorder(new EmptyBorder(0, 0, 10, 0));
        pnlContexto.add(pnlEncabezadoContexto, BorderLayout.NORTH);
        pnlContexto.add(pnlListaContexto, BorderLayout.CENTER);
        mostrarContextos(java.util.Collections.<FilaContexto>emptyList());

        JPanel pnlSur = new JPanel(new BorderLayout());
        pnlSur.setOpaque(false);
        pnlSur.add(pnlContexto, BorderLayout.NORTH);
        pnlSur.add(btnGenerarSeleccion, BorderLayout.SOUTH);

        add(pnlCabecera, BorderLayout.NORTH);
        add(pnlMarcoTexto, BorderLayout.CENTER);
        add(pnlSur, BorderLayout.SOUTH);
        habilitarGeneracionSeleccion(false);
    }

    private JMenuItem crearItemMenu(String texto, Tipo icono) {
        JMenuItem item = new JMenuItem(texto, new IconoVectorial(icono, 16));
        item.setUI(new BasicMenuItemUI());   // respeta los colores del tema en cualquier Look&Feel
        item.setFont(GestorTema.fuente(Font.PLAIN, 14f));
        item.setBorder(new EmptyBorder(8, 10, 8, 18));
        item.setIconTextGap(10);
        conFondo(item, p -> p.superficie);
        conTexto(item, p -> p.texto);
        return item;
    }

    // ------------------------------------------------------------------ Documento

    public void mostrarDocumento(String nombreArchivo, String contenido) {
        terminarEdicion();
        lblNombreArchivo.setText(nombreArchivo);
        lblNombreArchivo.setToolTipText("Documento del cuaderno: " + nombreArchivo);
        txtContenidoPDF.setText(contenido);
        txtContenidoPDF.setCaretPosition(0);
    }

    /** Vacía el visor (cuaderno sin documento principal). */
    public void mostrarSinDocumento() {
        terminarEdicion();
        lblNombreArchivo.setText(TEXTO_SIN_DOCUMENTO);
        lblNombreArchivo.setToolTipText(null);
        txtContenidoPDF.setText("");
    }

    public String getTextoCompleto() {
        return txtContenidoPDF.getText();
    }

    public String getTextoSeleccionado() {
        return txtContenidoPDF.getSelectedText();
    }

    // ------------------------------------------------------------------ Edición del texto

    public boolean estaEditando() {
        return editando;
    }

    /** Hace editable el texto; el botón cambia a «Listo». */
    public void iniciarEdicion() {
        editando = true;
        txtContenidoPDF.setEditable(true);
        txtContenidoPDF.getCaret().setVisible(true);
        txtContenidoPDF.requestFocusInWindow();
        btnEditarTexto.setText("Listo");
        btnEditarTexto.setIcon(new IconoVectorial(Tipo.GUARDAR, 15, p -> p.exito));
        pnlMarcoTexto.setColorBorde(p -> p.acento);
    }

    /** Vuelve a solo lectura (el Controlador ya leyó el texto). */
    public void terminarEdicion() {
        editando = false;
        txtContenidoPDF.setEditable(false);
        txtContenidoPDF.getCaret().setVisible(false);
        btnEditarTexto.setText("Editar");
        btnEditarTexto.setIcon(new IconoVectorial(Tipo.LAPIZ, 15));
        pnlMarcoTexto.setColorBorde(p -> p.borde);
    }

    public JButton getBtnEditarTexto() {
        return btnEditarTexto;
    }

    public int getTamanoFuente() {
        return txtContenidoPDF.getFont().getSize();
    }

    public void actualizarZoom(int tamano, boolean puedeAmpliar, boolean puedeReducir) {
        txtContenidoPDF.setFont(txtContenidoPDF.getFont().deriveFont((float) tamano));
        lblTamanoFuente.setText(tamano + " pt");
        btnZoomIn.setEnabled(puedeAmpliar);
        btnZoomOut.setEnabled(puedeReducir);
    }

    // ------------------------------------------------------------------ PDF de contexto (HU-18 / DM-90)

    /** Tarjetas de los PDF de contexto; las que tienen alerta muestran el motivo y cómo resolverlo. */
    public void mostrarContextos(List<FilaContexto> filas) {
        pnlListaContexto.removeAll();
        int disponibles = 0;
        for (FilaContexto fila : filas) {
            if (fila.alerta != Alerta.NO_ENCONTRADO) {
                disponibles++;
            }
        }
        lblContexto.setText("PDF de contexto (" + disponibles + "/" + documentor.modelo.ArchivoContexto.MAXIMO_ARCHIVOS + ")");
        if (filas.isEmpty()) {
            JLabel lblVacio = conTexto(new JLabel("Opcional: adjunta PDF completos para que la IA los use como contexto."),
                    p -> p.textoSecundario);
            lblVacio.setFont(GestorTema.fuente(Font.PLAIN, 12f));
            lblVacio.setAlignmentX(LEFT_ALIGNMENT);
            pnlListaContexto.add(lblVacio);
        }
        for (int i = 0; i < filas.size(); i++) {
            pnlListaContexto.add(crearTarjetaContexto(filas.get(i), i));
            pnlListaContexto.add(Box.createVerticalStrut(GestorTema.espacio(6)));
        }
        btnAgregarContexto.setEnabled(disponibles < documentor.modelo.ArchivoContexto.MAXIMO_ARCHIVOS);
        GestorTema.aplicarTema(pnlListaContexto);
        revalidate();
        repaint();
    }

    private PanelRedondeado crearTarjetaContexto(FilaContexto fila, int indice) {
        Function<GestorTema.Paleta, Color> colorAlerta = fila.alerta == Alerta.NO_ENCONTRADO ? p -> p.peligro
                : fila.alerta == Alerta.MODIFICADO ? p -> p.advertencia : null;
        PanelRedondeado tarjeta = new PanelRedondeado(new BorderLayout(10, 0), 10, p -> p.fondo,
                colorAlerta != null ? colorAlerta : p -> p.borde);
        int v = GestorTema.espacio(7);
        tarjeta.setBorder(new EmptyBorder(v, 10, v, 4));
        JLabel lblIcono = new JLabel(new IconoVectorial(colorAlerta != null ? Tipo.ALERTA : Tipo.DOCUMENTO, 18,
                colorAlerta != null ? colorAlerta : p -> p.acento));
        JLabel lblNombre = conTexto(new JLabel(fila.nombre), p -> p.texto);
        lblNombre.setFont(GestorTema.fuente(Font.BOLD, 12.5f));
        String detalle = fila.alerta == Alerta.NO_ENCONTRADO ? "Se movió o se borró: " + fila.detalle
                : fila.alerta == Alerta.MODIFICADO ? "Cambió en disco desde que se agregó · " + fila.detalle : fila.detalle;
        JLabel lblDetalle = conTexto(new JLabel(detalle), colorAlerta != null ? colorAlerta : p -> p.textoSecundario);
        lblDetalle.setFont(GestorTema.fuente(Font.PLAIN, 11f));
        lblNombre.setToolTipText(fila.nombre + " — " + detalle);
        lblDetalle.setToolTipText(detalle);
        JPanel pnlTextos = new JPanel(new java.awt.GridLayout(2, 1));
        pnlTextos.setOpaque(false);
        pnlTextos.add(lblNombre);
        pnlTextos.add(lblDetalle);

        JPanel pnlBotones = new JPanel(new FlowLayout(FlowLayout.RIGHT, 0, 0));
        pnlBotones.setOpaque(false);
        if (fila.alerta == Alerta.NO_ENCONTRADO) {
            BotonEstilizado btnUbicar = new BotonEstilizado("Ubicar", new IconoVectorial(Tipo.BUSCAR, 13), Variante.FANTASMA);
            btnUbicar.setToolTipText("Buscar «" + fila.nombre + "» en su nueva ubicación");
            btnUbicar.addActionListener(e -> accionUbicarContexto.accept(indice));
            pnlBotones.add(btnUbicar);
        }
        BotonEstilizado btnQuitar = new BotonEstilizado("", new IconoVectorial(Tipo.CERRAR, 12, p -> p.textoSecundario),
                Variante.FANTASMA);
        btnQuitar.setToolTipText("Quitar «" + fila.nombre + "» del cuaderno");
        btnQuitar.addActionListener(e -> accionQuitarContexto.accept(indice));
        pnlBotones.add(btnQuitar);

        tarjeta.add(lblIcono, BorderLayout.WEST);
        tarjeta.add(pnlTextos, BorderLayout.CENTER);
        tarjeta.add(pnlBotones, BorderLayout.EAST);
        tarjeta.setAlignmentX(LEFT_ALIGNMENT);
        tarjeta.setMaximumSize(new java.awt.Dimension(Integer.MAX_VALUE, tarjeta.getPreferredSize().height));
        return tarjeta;
    }

    /** Qué hacer al pulsar la ✕ de una tarjeta (recibe el índice). */
    public void setAccionQuitarContexto(IntConsumer accion) {
        this.accionQuitarContexto = accion;
    }

    /** Qué hacer al pulsar «Ubicar» en una tarjeta con alerta (recibe el índice). */
    public void setAccionUbicarContexto(IntConsumer accion) {
        this.accionUbicarContexto = accion;
    }

    public void habilitarAgregarContexto(boolean habilitar, int cantidadActual) {
        btnAgregarContexto.setEnabled(habilitar && cantidadActual < documentor.modelo.ArchivoContexto.MAXIMO_ARCHIVOS);
    }

    public JButton getBtnAgregarContexto() {
        return btnAgregarContexto;
    }

    public void habilitarGeneracionSeleccion(boolean habilitar) {
        btnGenerarSeleccion.setEnabled(habilitar);
    }

    public void mostrarMenuSeleccion() {
        GestorTema.Paleta p = GestorTema.actual();
        popGeneracionSeleccion.setBorder(BorderFactory.createLineBorder(p.borde));
        conFondo(popGeneracionSeleccion, pal -> pal.superficie);
        GestorTema.aplicarTema(popGeneracionSeleccion);
        popGeneracionSeleccion.show(btnGenerarSeleccion, 0, btnGenerarSeleccion.getHeight() + 4);
    }

    public JTextArea getTxtContenidoPDF() {
        return txtContenidoPDF;
    }

    public JButton getBtnZoomIn() {
        return btnZoomIn;
    }

    public JButton getBtnZoomOut() {
        return btnZoomOut;
    }

    public JButton getBtnGenerarSeleccion() {
        return btnGenerarSeleccion;
    }

    public JMenuItem getMniFlashcardsSeleccion() {
        return mniFlashcardsSeleccion;
    }

    public JMenuItem getMniExamenSeleccion() {
        return mniExamenSeleccion;
    }

    public JMenuItem getMniMapaSeleccion() {
        return mniMapaSeleccion;
    }

    public JMenuItem getMniInfografiaSeleccion() {
        return mniInfografiaSeleccion;
    }
}
