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
import java.awt.Component;
import java.awt.Dimension;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.event.KeyEvent;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.geom.RoundRectangle2D;
import java.util.List;
import java.util.function.Consumer;
import javax.swing.AbstractAction;
import javax.swing.BorderFactory;
import javax.swing.DefaultListModel;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JList;
import javax.swing.JMenuItem;
import javax.swing.JPanel;
import javax.swing.JPopupMenu;
import javax.swing.JScrollPane;
import javax.swing.JTextField;
import javax.swing.KeyStroke;
import javax.swing.ListCellRenderer;
import javax.swing.ListSelectionModel;
import javax.swing.border.EmptyBorder;
import javax.swing.plaf.basic.BasicMenuItemUI;

/**
 * Columna izquierda (Sprint 5 · v1.2): botón «+ Nuevo cuaderno», buscador en tiempo real por
 * título o contenido y lista de cuadernos con menú (clic derecho, F2 o Supr) para renombrar o
 * eliminar. Solo es interfaz: el Controlador decide qué hacer en cada acción.
 *
 * <p>Tarea DM-88 · área asignada: Yolotl Yetzi Barrera Chávez (YB).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class PanelCuadernos extends JPanel {

    private static final long serialVersionUID = 1L;
    public static final int ANCHO_PREFERIDO = 270;
    private static final String PLACEHOLDER_BUSQUEDA = "Buscar por título o contenido";

    /** Lo que la lista necesita mostrar de cada cuaderno (la Vista no conoce el Modelo). */
    public static final class Elemento {
        public final String id;
        public final String titulo;
        public final String detalle;

        public Elemento(String id, String titulo, String detalle) {
            this.id = id;
            this.titulo = titulo;
            this.detalle = detalle == null ? "" : detalle;
        }

        @Override
        public String toString() {
            return titulo;
        }
    }

    private final BotonEstilizado btnNuevoCuaderno;
    private final JTextField txtBuscarCuaderno;
    private final DefaultListModel<Elemento> mdlCuadernos = new DefaultListModel<>();
    private final JList<Elemento> lstCuadernos;
    private final JLabel lblSinResultados;
    private final JPopupMenu popMenuCuaderno;
    private final JMenuItem mniRenombrar;
    private final JMenuItem mniEliminar;

    private String idActivo;
    private boolean actualizandoLista;
    private Consumer<String> accionAbrir = id -> { };
    private Consumer<String> accionRenombrar = id -> { };
    private Consumer<String> accionEliminar = id -> { };

    public PanelCuadernos() {
        super(new BorderLayout(0, 12));
        conFondo(this, p -> p.superficie);
        setBorder(new EmptyBorder(18, 14, 12, 10));

        // ---------- Encabezado
        JLabel lblTitulo = conTexto(new JLabel("Cuadernos", new IconoVectorial(Tipo.CUADERNO, 18), JLabel.LEFT),
                p -> p.texto);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 15f));
        lblTitulo.setIconTextGap(8);

        btnNuevoCuaderno = new BotonEstilizado("Nuevo cuaderno", new IconoVectorial(Tipo.MAS, 15, p -> Color.WHITE),
                Variante.PRIMARIO);
        btnNuevoCuaderno.setToolTipText("Crear un cuaderno vacío para un tema nuevo");

        // ---------- Buscador
        txtBuscarCuaderno = new JTextField() {
            private static final long serialVersionUID = 1L;

            @Override
            protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                if (getText().isEmpty() && !hasFocus()) {
                    Graphics2D g2 = (Graphics2D) g.create();
                    GestorTema.prepararGraficos(g2);
                    g2.setColor(GestorTema.actual().textoSecundario);
                    g2.setFont(getFont());
                    FontMetrics fm = g2.getFontMetrics();
                    g2.drawString(PLACEHOLDER_BUSQUEDA, getInsets().left, (getHeight() + fm.getAscent() - fm.getDescent()) / 2);
                    g2.dispose();
                }
            }
        };
        txtBuscarCuaderno.setOpaque(false);
        txtBuscarCuaderno.setBorder(BorderFactory.createEmptyBorder(6, 4, 6, 4));
        conTexto(txtBuscarCuaderno, p -> p.texto);
        txtBuscarCuaderno.setFont(GestorTema.fuente(Font.PLAIN, 13f));
        txtBuscarCuaderno.setToolTipText("Filtra los cuadernos mientras escribes (título, fuentes, flashcards y preguntas)");
        txtBuscarCuaderno.addFocusListener(new java.awt.event.FocusAdapter() {
            @Override
            public void focusGained(java.awt.event.FocusEvent e) {
                txtBuscarCuaderno.repaint();
            }

            @Override
            public void focusLost(java.awt.event.FocusEvent e) {
                txtBuscarCuaderno.repaint();
            }
        });
        PanelRedondeado pnlBuscador = new PanelRedondeado(new BorderLayout(6, 0), 10, p -> p.fondo, p -> p.borde);
        pnlBuscador.setBorder(new EmptyBorder(2, 10, 2, 8));
        pnlBuscador.add(new JLabel(new IconoVectorial(Tipo.BUSCAR, 14, p -> p.textoSecundario)), BorderLayout.WEST);
        pnlBuscador.add(txtBuscarCuaderno, BorderLayout.CENTER);

        JPanel pnlNorte = new JPanel();
        pnlNorte.setOpaque(false);
        pnlNorte.setLayout(new javax.swing.BoxLayout(pnlNorte, javax.swing.BoxLayout.Y_AXIS));
        for (JComponent c : new JComponent[]{lblTitulo, btnNuevoCuaderno, pnlBuscador}) {
            c.setAlignmentX(LEFT_ALIGNMENT);
            c.setMaximumSize(new Dimension(Integer.MAX_VALUE, c.getPreferredSize().height));
            pnlNorte.add(c);
            pnlNorte.add(javax.swing.Box.createVerticalStrut(10));
        }

        // ---------- Lista
        lstCuadernos = new JList<>(mdlCuadernos);
        lstCuadernos.setOpaque(false);
        lstCuadernos.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        lstCuadernos.setCellRenderer(new RenderizadorCuaderno());
        lstCuadernos.setFixedCellHeight(-1);
        lstCuadernos.setToolTipText("Clic: abrir · Clic derecho, F2 o Supr: renombrar o eliminar");
        lstCuadernos.addListSelectionListener(e -> {
            Elemento elegido = lstCuadernos.getSelectedValue();
            if (!e.getValueIsAdjusting() && !actualizandoLista && elegido != null && !elegido.id.equals(idActivo)) {
                accionAbrir.accept(elegido.id);
            }
        });

        popMenuCuaderno = new JPopupMenu();
        mniRenombrar = crearItemMenu("Renombrar", Tipo.LAPIZ);
        mniEliminar = crearItemMenu("Eliminar", Tipo.PAPELERA);
        mniRenombrar.addActionListener(e -> accionSobreSeleccion(accionRenombrar));
        mniEliminar.addActionListener(e -> accionSobreSeleccion(accionEliminar));
        popMenuCuaderno.add(mniRenombrar);
        popMenuCuaderno.add(mniEliminar);
        lstCuadernos.addMouseListener(new MouseAdapter() {
            @Override
            public void mousePressed(MouseEvent e) {
                mostrarMenuSiCorresponde(e);
            }

            @Override
            public void mouseReleased(MouseEvent e) {
                mostrarMenuSiCorresponde(e);
            }
        });
        lstCuadernos.getInputMap().put(KeyStroke.getKeyStroke(KeyEvent.VK_F2, 0), "renombrarCuaderno");
        lstCuadernos.getInputMap().put(KeyStroke.getKeyStroke(KeyEvent.VK_DELETE, 0), "eliminarCuaderno");
        lstCuadernos.getActionMap().put("renombrarCuaderno", accion(() -> accionSobreSeleccion(accionRenombrar)));
        lstCuadernos.getActionMap().put("eliminarCuaderno", accion(() -> accionSobreSeleccion(accionEliminar)));

        JScrollPane scrCuadernos = new JScrollPane(lstCuadernos);
        scrCuadernos.setOpaque(false);
        scrCuadernos.getViewport().setOpaque(false);
        scrCuadernos.setBorder(null);
        scrCuadernos.setHorizontalScrollBarPolicy(JScrollPane.HORIZONTAL_SCROLLBAR_NEVER);
        ScrollBarModerno.aplicar(scrCuadernos);

        lblSinResultados = conTexto(new JLabel(" ", JLabel.CENTER), p -> p.textoSecundario);
        lblSinResultados.setFont(GestorTema.fuente(Font.PLAIN, 12f));

        add(pnlNorte, BorderLayout.NORTH);
        add(scrCuadernos, BorderLayout.CENTER);
        add(lblSinResultados, BorderLayout.SOUTH);
        setPreferredSize(new Dimension(ANCHO_PREFERIDO, 400));
    }

    private static AbstractAction accion(Runnable r) {
        return new AbstractAction() {
            private static final long serialVersionUID = 1L;

            @Override
            public void actionPerformed(java.awt.event.ActionEvent e) {
                r.run();
            }
        };
    }

    private JMenuItem crearItemMenu(String texto, Tipo icono) {
        JMenuItem item = new JMenuItem(texto, new IconoVectorial(icono, 15));
        item.setUI(new BasicMenuItemUI());
        item.setFont(GestorTema.fuente(Font.PLAIN, 13f));
        item.setBorder(new EmptyBorder(7, 10, 7, 18));
        item.setIconTextGap(10);
        conFondo(item, p -> p.superficie);
        conTexto(item, p -> p.texto);
        return item;
    }

    private void mostrarMenuSiCorresponde(MouseEvent e) {
        if (!e.isPopupTrigger()) {
            return;
        }
        int indice = lstCuadernos.locationToIndex(e.getPoint());
        if (indice < 0 || !lstCuadernos.getCellBounds(indice, indice).contains(e.getPoint())) {
            return;
        }
        lstCuadernos.setSelectedIndex(indice);
        popMenuCuaderno.setBorder(BorderFactory.createLineBorder(GestorTema.actual().borde));
        conFondo(popMenuCuaderno, p -> p.superficie);
        GestorTema.aplicarTema(popMenuCuaderno);
        popMenuCuaderno.show(lstCuadernos, e.getX(), e.getY());
    }

    private void accionSobreSeleccion(Consumer<String> accion) {
        Elemento elegido = lstCuadernos.getSelectedValue();
        if (elegido != null) {
            accion.accept(elegido.id);
        }
    }

    // ------------------------------------------------------------------ API para el Controlador

    /**
     * Muestra la lista sin disparar la acción de abrir.
     * @param idActivo cuaderno abierto (se resalta y queda seleccionado)
     * @param busqueda texto buscado, para el mensaje cuando no hay resultados
     */
    public void mostrarCuadernos(List<Elemento> elementos, String idActivo, String busqueda) {
        actualizandoLista = true;
        try {
            this.idActivo = idActivo;
            mdlCuadernos.clear();
            int seleccion = -1;
            for (Elemento elemento : elementos) {
                if (elemento.id.equals(idActivo)) {
                    seleccion = mdlCuadernos.size();
                }
                mdlCuadernos.addElement(elemento);
            }
            if (seleccion >= 0) {
                lstCuadernos.setSelectedIndex(seleccion);
                lstCuadernos.ensureIndexIsVisible(seleccion);
            } else {
                lstCuadernos.clearSelection();
            }
            boolean buscando = busqueda != null && !busqueda.trim().isEmpty();
            lblSinResultados.setText(elementos.isEmpty()
                    ? (buscando ? "Sin resultados para «" + busqueda.trim() + "»" : "Aún no tienes cuadernos guardados")
                    : elementos.size() + (elementos.size() == 1 ? " cuaderno" : " cuadernos"));
        } finally {
            actualizandoLista = false;
        }
        lstCuadernos.repaint();
    }

    public void setAccionAbrir(Consumer<String> accion) {
        this.accionAbrir = accion;
    }

    public void setAccionRenombrar(Consumer<String> accion) {
        this.accionRenombrar = accion;
    }

    public void setAccionEliminar(Consumer<String> accion) {
        this.accionEliminar = accion;
    }

    public void setHabilitado(boolean habilitado) {
        btnNuevoCuaderno.setEnabled(habilitado);
        lstCuadernos.setEnabled(habilitado);
    }

    public BotonEstilizado getBtnNuevoCuaderno() {
        return btnNuevoCuaderno;
    }

    public JTextField getTxtBuscarCuaderno() {
        return txtBuscarCuaderno;
    }

    /** Recalcula la altura de las filas (cambio de escala o densidad). */
    public void refrescarFilas() {
        lstCuadernos.setFixedCellHeight(10);
        lstCuadernos.setFixedCellHeight(-1);
        lstCuadernos.revalidate();
        lstCuadernos.repaint();
    }

    // ------------------------------------------------------------------ Renderizado de cada fila

    /** Fila con título y detalle; el cuaderno abierto lleva una barra de acento a la izquierda. */
    private final class RenderizadorCuaderno extends JComponent implements ListCellRenderer<Elemento> {
        private static final long serialVersionUID = 1L;
        private Elemento elemento;
        private boolean seleccionado;
        private boolean activo;

        @Override
        public Component getListCellRendererComponent(JList<? extends Elemento> lista, Elemento valor, int indice,
                                                      boolean estaSeleccionado, boolean tieneFoco) {
            this.elemento = valor;
            this.seleccionado = estaSeleccionado;
            this.activo = valor != null && valor.id.equals(idActivo);
            setToolTipText(valor == null ? null : valor.titulo + " — " + valor.detalle);
            return this;
        }

        @Override
        public Dimension getPreferredSize() {
            FontMetrics titulo = getFontMetrics(GestorTema.fuente(Font.BOLD, 13f));
            FontMetrics detalle = getFontMetrics(GestorTema.fuente(Font.PLAIN, 11.5f));
            int alto = titulo.getHeight() + detalle.getHeight() + 2 * GestorTema.espacio(10) + 4;
            return new Dimension(ANCHO_PREFERIDO - 30, alto);
        }

        @Override
        protected void paintComponent(Graphics g) {
            if (elemento == null) {
                return;
            }
            Graphics2D g2 = (Graphics2D) g.create();
            GestorTema.prepararGraficos(g2);
            GestorTema.Paleta p = GestorTema.actual();
            int margen = 2;
            RoundRectangle2D fondo = new RoundRectangle2D.Double(margen, margen, getWidth() - 2 * margen - 4,
                    getHeight() - 2 * margen, 12, 12);
            if (seleccionado || activo) {
                g2.setColor(GestorTema.conAlfa(p.acento, activo ? 46 : 26));
                g2.fill(fondo);
            }
            if (activo) {
                g2.setColor(p.acento);
                g2.fillRoundRect(margen + 2, getHeight() / 2 - 10, 3, 20, 3, 3);
            }
            int x = 14;
            int ancho = getWidth() - x - 14;
            Font fuenteTitulo = GestorTema.fuente(Font.BOLD, 13f);
            Font fuenteDetalle = GestorTema.fuente(Font.PLAIN, 11.5f);
            FontMetrics fmTitulo = g2.getFontMetrics(fuenteTitulo);
            FontMetrics fmDetalle = g2.getFontMetrics(fuenteDetalle);
            int y = GestorTema.espacio(10) + fmTitulo.getAscent() + 2;
            g2.setFont(fuenteTitulo);
            g2.setColor(activo ? p.acento : p.texto);
            g2.drawString(recortar(elemento.titulo, fmTitulo, ancho), x, y);
            g2.setFont(fuenteDetalle);
            g2.setColor(p.textoSecundario);
            g2.drawString(recortar(elemento.detalle, fmDetalle, ancho), x, y + fmDetalle.getHeight() + 1);
            g2.dispose();
        }

        private String recortar(String texto, FontMetrics fm, int ancho) {
            if (fm.stringWidth(texto) <= ancho) {
                return texto;
            }
            String t = texto;
            while (t.length() > 1 && fm.stringWidth(t + "…") > ancho) {
                t = t.substring(0, t.length() - 1);
            }
            return t.trim() + "…";
        }
    }
}
