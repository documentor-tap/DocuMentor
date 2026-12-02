package documentor.vista;

import static documentor.vista.GestorTema.conFondo;
import static documentor.vista.GestorTema.conTexto;

import documentor.vista.componentes.BotonEstilizado;
import documentor.vista.componentes.BotonEstilizado.Variante;
import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import documentor.vista.componentes.LayoutCentrado;
import documentor.vista.componentes.PanelRedondeado;
import documentor.vista.componentes.ScrollBarModerno;
import documentor.vista.componentes.TextoAjustable;
import java.awt.BorderLayout;
import java.awt.CardLayout;
import java.awt.Color;
import java.awt.Component;
import java.awt.Cursor;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JProgressBar;
import javax.swing.JScrollPane;
import javax.swing.border.EmptyBorder;
import javax.swing.plaf.basic.BasicProgressBarUI;

/**
 * Columna derecha (Sprint 5 · v1.2): pestañas para alternar entre <b>Flashcards</b>,
 * <b>Examen</b>, <b>Mapa mental</b> e <b>Infografía</b>, controles de escala de fuente y
 * densidad, y un CardLayout con los estados VACIO → CARGA → herramienta → RESULTADO.
 *
 * <p>Tarea DM-87 · área asignada: Ricardo Ambriz Ríos (RA).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class InteractiveView extends JPanel {

    private static final long serialVersionUID = 1L;

    /** Herramientas del panel (la Vista no depende del enum del Modelo). */
    public enum Herramienta {
        FLASHCARDS("Flashcards", Tipo.RAYO, "flashcards"),
        EXAMEN("Examen", Tipo.DOCUMENTO, "examen"),
        MAPA_MENTAL("Mapa mental", Tipo.MAPA, "mapa mental"),
        INFOGRAFIA("Infografía", Tipo.GRAFICA, "infografía");

        final String etiqueta;
        final Tipo icono;
        final String nombre;

        Herramienta(String etiqueta, Tipo icono, String nombre) {
            this.etiqueta = etiqueta;
            this.icono = icono;
            this.nombre = nombre;
        }

        public String getEtiqueta() {
            return etiqueta;
        }
    }

    public static final String TARJETA_VACIA = "VACIO";
    public static final String TARJETA_HERRAMIENTA_VACIA = "HERRAMIENTA_VACIA";
    public static final String TARJETA_CARGA = "CARGA";
    public static final String TARJETA_FLASHCARDS = "FLASHCARDS";
    public static final String TARJETA_EXAMEN = "EXAMEN";
    public static final String TARJETA_RESULTADO = "RESULTADO";
    public static final String TARJETA_MAPA = "MAPA";
    public static final String TARJETA_INFOGRAFIA = "INFOGRAFIA";

    /** La tarjeta crece con el panel hasta este ancho. */
    private static final int ANCHO_MAXIMO_TARJETA = 1100;
    private static final int MARGEN_TARJETA = 36;

    private final CardLayout cardLayout = new CardLayout();
    private final JPanel pnlTarjetas;
    private final FlashcardView pnlFlashcards;
    private final ExamenView pnlExamen;
    private final List<LayoutCentrado> layoutsCentrados = new ArrayList<>();
    private final List<PanelRedondeado> tarjetas = new ArrayList<>();

    // Barra de herramientas
    private final Map<Herramienta, Pestana> pestanas = new EnumMap<>(Herramienta.class);
    private final BotonEstilizado btnReducirTexto;
    private final BotonEstilizado btnAmpliarTexto;
    private final JLabel lblEscala;
    private final BotonEstilizado btnDensidad;
    private Consumer<Herramienta> accionPestana = h -> { };
    private Herramienta herramientaActiva = Herramienta.FLASHCARDS;

    // Estado vacío de cada herramienta
    private final JLabel lblIconoHerramienta;
    private final JLabel lblTituloHerramienta;
    private final TextoAjustable lblDescripcionHerramienta;
    private final BotonEstilizado btnGenerarHerramienta;

    // Carga
    private final JLabel lblTituloCarga;
    private final JLabel lblPasoCarga;
    private final JProgressBar prgGeneracion;

    // Resultado del examen
    private final JLabel lblPuntaje;
    private final JLabel lblPorcentaje;
    private final TextoAjustable lblMensajeResultado;
    private final BotonEstilizado btnRepetirExamen;

    // Mapa mental e infografía (vista de esquema; DM-91 y DM-94 las reemplazan por vistas gráficas)
    private final JPanel pnlContenedorMapa;
    private final JPanel pnlContenedorInfografia;

    private String tarjetaVisible = TARJETA_VACIA;

    public InteractiveView() {
        super(new BorderLayout());
        conFondo(this, p -> p.fondo);

        pnlTarjetas = new JPanel(cardLayout);
        pnlTarjetas.setOpaque(false);
        pnlFlashcards = new FlashcardView();
        pnlExamen = new ExamenView();

        // ---------- Barra de herramientas: pestañas + escala + densidad
        JPanel pnlPestanas = new JPanel(new FlowLayout(FlowLayout.LEFT, 4, 0)) {
            private static final long serialVersionUID = 1L;

            /** Si las pestañas no caben con texto (ventana angosta o escala grande), se muestran solo con icono. */
            @Override
            public void doLayout() {
                int necesario = 0;
                for (Pestana pestana : pestanas.values()) {
                    necesario += pestana.anchoCompleto() + 4;
                }
                boolean soloIconos = getWidth() > 0 && necesario > getWidth();
                for (Pestana pestana : pestanas.values()) {
                    pestana.setSoloIcono(soloIconos);
                }
                super.doLayout();
            }
        };
        pnlPestanas.setOpaque(false);
        for (Herramienta h : Herramienta.values()) {
            Pestana pestana = new Pestana(h);
            pestanas.put(h, pestana);
            pnlPestanas.add(pestana);
        }
        btnReducirTexto = new BotonEstilizado("A−", null, Variante.FANTASMA);
        btnReducirTexto.setToolTipText("Reducir el tamaño del texto de toda la aplicación");
        btnAmpliarTexto = new BotonEstilizado("A+", null, Variante.FANTASMA);
        btnAmpliarTexto.setToolTipText("Ampliar el tamaño del texto de toda la aplicación");
        lblEscala = conTexto(new JLabel("100 %"), p -> p.textoSecundario);
        lblEscala.setFont(GestorTema.fuente(Font.PLAIN, 12f));
        lblEscala.setToolTipText("Escala tipográfica actual");
        btnDensidad = new BotonEstilizado("Cómoda", new IconoVectorial(Tipo.LISTA, 14), Variante.FANTASMA);
        btnDensidad.setToolTipText("Alternar densidad cómoda/compacta (márgenes y espaciado)");
        JPanel pnlAjustes = new JPanel(new FlowLayout(FlowLayout.RIGHT, 2, 0));
        pnlAjustes.setOpaque(false);
        pnlAjustes.add(btnReducirTexto);
        pnlAjustes.add(lblEscala);
        pnlAjustes.add(btnAmpliarTexto);
        pnlAjustes.add(Box.createHorizontalStrut(6));
        pnlAjustes.add(btnDensidad);

        JPanel pnlBarra = new JPanel(new BorderLayout()) {
            private static final long serialVersionUID = 1L;

            @Override
            protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                g.setColor(GestorTema.actual().borde);
                g.fillRect(0, getHeight() - 1, getWidth(), 1);
            }
        };
        conFondo(pnlBarra, p -> p.superficie);
        pnlBarra.setBorder(new EmptyBorder(6, 12, 0, 12));
        pnlBarra.add(pnlPestanas, BorderLayout.CENTER);
        pnlBarra.add(pnlAjustes, BorderLayout.EAST);

        // ---------- Estado vacío de una herramienta
        lblIconoHerramienta = new JLabel(new IconoVectorial(Tipo.RAYO, 48, p -> p.acento));
        lblTituloHerramienta = conTexto(new JLabel(" ", JLabel.CENTER), p -> p.texto);
        lblTituloHerramienta.setFont(GestorTema.fuente(Font.BOLD, 20f));
        lblDescripcionHerramienta = conTexto(new TextoAjustable("", GestorTema.fuente(Font.PLAIN, 15f), true),
                p -> p.textoSecundario);
        btnGenerarHerramienta = new BotonEstilizado("Generar", new IconoVectorial(Tipo.RAYO, 16, p -> Color.WHITE),
                Variante.PRIMARIO);

        // ---------- Carga
        lblTituloCarga = conTexto(new JLabel("Generando material...", JLabel.CENTER), p -> p.texto);
        lblTituloCarga.setFont(GestorTema.fuente(Font.BOLD, 20f));
        prgGeneracion = new JProgressBar();
        prgGeneracion.setUI(new BasicProgressBarUI());
        prgGeneracion.setIndeterminate(true);
        prgGeneracion.setBorderPainted(false);
        prgGeneracion.setPreferredSize(new Dimension(380, 8));
        prgGeneracion.setMaximumSize(new Dimension(380, 8));
        prgGeneracion.setToolTipText("Generando material, espera un momento");
        conFondo(prgGeneracion, p -> p.borde);
        conTexto(prgGeneracion, p -> p.acento);
        lblPasoCarga = conTexto(new JLabel(" ", JLabel.CENTER), p -> p.textoSecundario);
        lblPasoCarga.setFont(GestorTema.fuente(Font.PLAIN, 14f));

        // ---------- Resultado
        lblPuntaje = conTexto(new JLabel("0 / 0", JLabel.CENTER), p -> p.acento);
        lblPuntaje.setFont(GestorTema.fuente(Font.BOLD, 52f));
        lblPorcentaje = conTexto(new JLabel(" ", JLabel.CENTER), p -> p.texto);
        lblPorcentaje.setFont(GestorTema.fuente(Font.BOLD, 18f));
        lblMensajeResultado = conTexto(new TextoAjustable("", GestorTema.fuente(Font.PLAIN, 16f), true),
                p -> p.textoSecundario);
        btnRepetirExamen = new BotonEstilizado("Repetir examen", new IconoVectorial(Tipo.VOLTEAR, 16,
                p -> Color.WHITE), Variante.PRIMARIO);
        btnRepetirExamen.setToolTipText("Volver a responder el mismo examen desde la primera pregunta");

        pnlContenedorMapa = new JPanel(new BorderLayout());
        pnlContenedorMapa.setOpaque(false);
        pnlContenedorInfografia = new JPanel(new BorderLayout());
        pnlContenedorInfografia.setOpaque(false);

        pnlTarjetas.add(centrar(crearPanelVacio()), TARJETA_VACIA);
        pnlTarjetas.add(centrar(crearPanelHerramientaVacia()), TARJETA_HERRAMIENTA_VACIA);
        pnlTarjetas.add(centrar(crearPanelCarga()), TARJETA_CARGA);
        pnlTarjetas.add(centrar(pnlFlashcards), TARJETA_FLASHCARDS);
        pnlTarjetas.add(centrar(pnlExamen), TARJETA_EXAMEN);
        pnlTarjetas.add(centrar(crearPanelResultado()), TARJETA_RESULTADO);
        pnlTarjetas.add(pnlContenedorMapa, TARJETA_MAPA);
        pnlTarjetas.add(pnlContenedorInfografia, TARJETA_INFOGRAFIA);
        add(pnlBarra, BorderLayout.NORTH);
        add(pnlTarjetas, BorderLayout.CENTER);
        marcarPestana(Herramienta.FLASHCARDS);
    }

    private JPanel centrar(JComponent contenido) {
        LayoutCentrado layout = new LayoutCentrado(ANCHO_MAXIMO_TARJETA, MARGEN_TARJETA);
        layoutsCentrados.add(layout);
        JPanel contenedor = new JPanel(layout);
        contenedor.setOpaque(false);
        contenedor.add(contenido);
        return contenedor;
    }

    private PanelRedondeado crearTarjeta() {
        PanelRedondeado tarjeta = new PanelRedondeado(null, 18, p -> p.superficie, p -> p.borde);
        tarjeta.setLayout(new BoxLayout(tarjeta, BoxLayout.Y_AXIS));
        tarjeta.setBorder(new EmptyBorder(36, 44, 36, 44));
        tarjetas.add(tarjeta);
        return tarjeta;
    }

    private static void agregarCentrado(JPanel contenedor, JComponent componente) {
        componente.setAlignmentX(Component.CENTER_ALIGNMENT);
        contenedor.add(componente);
    }

    private JPanel crearPanelVacio() {
        PanelRedondeado tarjeta = crearTarjeta();
        JLabel lblIcono = new JLabel(new IconoVectorial(Tipo.LIBROS, 64));
        JLabel lblTitulo = conTexto(new JLabel("Comienza a estudiar con DocuMentor", JLabel.CENTER), p -> p.texto);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 22f));
        TextoAjustable lblInstrucciones = conTexto(new TextoAjustable(
                "1.  Crea un cuaderno (columna izquierda) o pulsa «Abrir documento».\n"
                        + "2.  Elige una herramienta arriba: Flashcards, Examen, Mapa mental o Infografía.\n"
                        + "3.  ¿Solo te interesa un fragmento? Resáltalo en Fuentes y usa «Generar desde selección».\n"
                        + "4.  Opcional: adjunta PDF completos como contexto para la IA.\n"
                        + "5.  Todo se guarda solo en tu cuaderno; exporta a .txt, .csv, PNG o HTML.",
                GestorTema.fuente(Font.PLAIN, 15f), false), p -> p.textoSecundario);
        JLabel lblAtajos = conTexto(new JLabel("Atajos en flashcards: Espacio = voltear  ·  ← / → = navegar",
                JLabel.CENTER), p -> p.acento);
        lblAtajos.setFont(GestorTema.fuente(Font.PLAIN, 13f));
        agregarCentrado(tarjeta, lblIcono);
        tarjeta.add(Box.createVerticalStrut(18));
        agregarCentrado(tarjeta, lblTitulo);
        tarjeta.add(Box.createVerticalStrut(20));
        agregarCentrado(tarjeta, lblInstrucciones);
        tarjeta.add(Box.createVerticalStrut(20));
        agregarCentrado(tarjeta, lblAtajos);
        return tarjeta;
    }

    private JPanel crearPanelHerramientaVacia() {
        PanelRedondeado tarjeta = crearTarjeta();
        JPanel pnlBoton = new JPanel(new FlowLayout(FlowLayout.CENTER, 0, 0));
        pnlBoton.setOpaque(false);
        pnlBoton.add(btnGenerarHerramienta);
        agregarCentrado(tarjeta, lblIconoHerramienta);
        tarjeta.add(Box.createVerticalStrut(14));
        agregarCentrado(tarjeta, lblTituloHerramienta);
        tarjeta.add(Box.createVerticalStrut(12));
        agregarCentrado(tarjeta, lblDescripcionHerramienta);
        tarjeta.add(Box.createVerticalStrut(22));
        agregarCentrado(tarjeta, pnlBoton);
        return tarjeta;
    }

    private JPanel crearPanelCarga() {
        PanelRedondeado tarjeta = crearTarjeta();
        tarjeta.setBorder(new EmptyBorder(48, 44, 48, 44));
        agregarCentrado(tarjeta, lblTituloCarga);
        tarjeta.add(Box.createVerticalStrut(22));
        agregarCentrado(tarjeta, prgGeneracion);
        tarjeta.add(Box.createVerticalStrut(16));
        agregarCentrado(tarjeta, lblPasoCarga);
        return tarjeta;
    }

    private JPanel crearPanelResultado() {
        PanelRedondeado tarjeta = crearTarjeta();
        JLabel lblTitulo = conTexto(new JLabel("RESULTADO DEL EXAMEN", JLabel.CENTER), p -> p.textoSecundario);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 13f));
        JPanel pnlBoton = new JPanel(new FlowLayout(FlowLayout.CENTER, 0, 0));
        pnlBoton.setOpaque(false);
        pnlBoton.add(btnRepetirExamen);
        agregarCentrado(tarjeta, lblTitulo);
        tarjeta.add(Box.createVerticalStrut(14));
        agregarCentrado(tarjeta, lblPuntaje);
        tarjeta.add(Box.createVerticalStrut(4));
        agregarCentrado(tarjeta, lblPorcentaje);
        tarjeta.add(Box.createVerticalStrut(14));
        agregarCentrado(tarjeta, lblMensajeResultado);
        tarjeta.add(Box.createVerticalStrut(22));
        agregarCentrado(tarjeta, pnlBoton);
        return tarjeta;
    }

    // ------------------------------------------------------------------ Pestañas

    public void setAccionPestana(Consumer<Herramienta> accion) {
        this.accionPestana = accion;
    }

    /** Resalta la pestaña sin disparar la acción. */
    public void marcarPestana(Herramienta herramienta) {
        herramientaActiva = herramienta;
        for (Pestana pestana : pestanas.values()) {
            pestana.repaint();
        }
    }

    public Herramienta getHerramientaActiva() {
        return herramientaActiva;
    }

    public void habilitarPestanas(boolean habilitar) {
        for (Pestana pestana : pestanas.values()) {
            pestana.setEnabled(habilitar);
        }
    }

    /** Pestaña con icono y texto; la activa lleva una línea de acento abajo. */
    private final class Pestana extends JComponent {
        private static final long serialVersionUID = 1L;
        private final Herramienta herramienta;
        private boolean encima;
        private boolean soloIcono;

        Pestana(Herramienta herramienta) {
            this.herramienta = herramienta;
            setFont(GestorTema.fuente(Font.BOLD, 13f));
            setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
            setToolTipText("Ver " + herramienta.nombre);
            addMouseListener(new MouseAdapter() {
                @Override
                public void mouseClicked(MouseEvent e) {
                    if (isEnabled() && herramienta != herramientaActiva) {
                        accionPestana.accept(herramienta);
                    }
                }

                @Override
                public void mouseEntered(MouseEvent e) {
                    encima = true;
                    repaint();
                }

                @Override
                public void mouseExited(MouseEvent e) {
                    encima = false;
                    repaint();
                }
            });
        }

        int anchoCompleto() {
            return getFontMetrics(getFont()).stringWidth(herramienta.etiqueta) + 16 + 8 + 24;
        }

        void setSoloIcono(boolean soloIcono) {
            if (this.soloIcono != soloIcono) {
                this.soloIcono = soloIcono;
                setToolTipText(soloIcono ? herramienta.etiqueta : "Ver " + herramienta.nombre);
                invalidate();
            }
        }

        @Override
        public Dimension getPreferredSize() {
            FontMetrics fm = getFontMetrics(getFont());
            return new Dimension(soloIcono ? 16 + 24 : anchoCompleto(), fm.getHeight() + 22);
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            GestorTema.prepararGraficos(g2);
            GestorTema.Paleta p = GestorTema.actual();
            boolean activa = herramienta == herramientaActiva;
            if (encima && isEnabled() && !activa) {
                g2.setColor(p.superficieHover);
                g2.fillRoundRect(2, 4, getWidth() - 4, getHeight() - 8, 10, 10);
            }
            Color color = !isEnabled() ? GestorTema.conAlfa(p.textoSecundario, 120) : activa ? p.acento : p.textoSecundario;
            new IconoVectorial(herramienta.icono, 16, pal -> color).paintIcon(this, g2, 12, (getHeight() - 16) / 2 - 1);
            if (!soloIcono) {
                g2.setFont(getFont());
                g2.setColor(activa ? p.texto : color);
                FontMetrics fm = g2.getFontMetrics();
                g2.drawString(herramienta.etiqueta, 12 + 16 + 8, (getHeight() + fm.getAscent() - fm.getDescent()) / 2 - 1);
            }
            if (activa) {
                g2.setColor(p.acento);
                g2.fillRoundRect(8, getHeight() - 3, getWidth() - 16, 3, 3, 3);
            }
            g2.dispose();
        }
    }

    // ------------------------------------------------------------------ Escala y densidad (DM-95)

    public void mostrarAjustes(float escala, boolean compacta, boolean puedeReducir, boolean puedeAmpliar) {
        lblEscala.setText(Math.round(escala * 100) + " %");
        btnReducirTexto.setEnabled(puedeReducir);
        btnAmpliarTexto.setEnabled(puedeAmpliar);
        btnDensidad.setText(compacta ? "Compacta" : "Cómoda");
    }

    /** Ajusta márgenes de tarjetas según {@link GestorTema#esCompacta()}. */
    public void aplicarDensidad() {
        for (LayoutCentrado layout : layoutsCentrados) {
            layout.setMargen(GestorTema.espacio(MARGEN_TARJETA));
        }
        for (PanelRedondeado tarjeta : tarjetas) {
            int v = GestorTema.espacio(36);
            int h = GestorTema.espacio(44);
            tarjeta.setBorder(new EmptyBorder(v, h, v, h));
        }
        revalidate();
        repaint();
    }

    public JButton getBtnReducirTexto() {
        return btnReducirTexto;
    }

    public JButton getBtnAmpliarTexto() {
        return btnAmpliarTexto;
    }

    public JButton getBtnDensidad() {
        return btnDensidad;
    }

    // ------------------------------------------------------------------ Cambios de estado

    private void mostrar(String tarjeta) {
        tarjetaVisible = tarjeta;
        cardLayout.show(pnlTarjetas, tarjeta);
    }

    public void mostrarVacio() {
        mostrar(TARJETA_VACIA);
    }

    /**
     * Estado vacío de una herramienta con su botón «Generar».
     * @param hayFuentes {@code false} deshabilita el botón y explica qué falta
     */
    public void mostrarHerramientaVacia(Herramienta herramienta, boolean hayFuentes) {
        marcarPestana(herramienta);
        lblIconoHerramienta.setIcon(new IconoVectorial(herramienta.icono, 48, p -> p.acento));
        lblTituloHerramienta.setText("Aún no hay " + (herramienta == Herramienta.EXAMEN ? "examen"
                : herramienta == Herramienta.FLASHCARDS ? "flashcards"
                : herramienta == Herramienta.MAPA_MENTAL ? "mapa mental" : "infografía") + " en este cuaderno");
        String descripcion;
        switch (herramienta) {
            case FLASHCARDS:
                descripcion = "Tarjetas de pregunta y respuesta para repasar con Espacio y las flechas.";
                break;
            case EXAMEN:
                descripcion = "Preguntas de opción múltiple con retroalimentación inmediata y puntaje final.";
                break;
            case MAPA_MENTAL:
                descripcion = "Un nodo central con ramas y subtemas para ver de un vistazo cómo se relacionan las ideas.";
                break;
            default:
                descripcion = "Datos clave, bloques comparativos y una síntesis en una sola lámina, lista para exportar.";
        }
        lblDescripcionHerramienta.setTexto(hayFuentes ? descripcion
                : descripcion + "\n\nPrimero abre un documento o agrega un PDF de contexto en Fuentes.");
        btnGenerarHerramienta.setText("Generar " + herramienta.nombre);
        btnGenerarHerramienta.setIcon(new IconoVectorial(herramienta.icono, 16, p -> Color.WHITE));
        btnGenerarHerramienta.setEnabled(hayFuentes);
        btnGenerarHerramienta.setToolTipText(hayFuentes ? "Crear " + herramienta.nombre + " con las fuentes del cuaderno"
                : "Necesitas una fuente: abre un documento o agrega un PDF");
        mostrar(TARJETA_HERRAMIENTA_VACIA);
    }

    public JButton getBtnGenerarHerramienta() {
        return btnGenerarHerramienta;
    }

    public void mostrarCarga(String titulo, String paso) {
        lblTituloCarga.setText(titulo);
        lblPasoCarga.setText(paso);
        mostrar(TARJETA_CARGA);
    }

    public void actualizarPasoCarga(String paso) {
        lblPasoCarga.setText(paso);
    }

    public void mostrarFlashcards() {
        marcarPestana(Herramienta.FLASHCARDS);
        mostrar(TARJETA_FLASHCARDS);
    }

    public void mostrarExamen() {
        marcarPestana(Herramienta.EXAMEN);
        mostrar(TARJETA_EXAMEN);
    }

    public void mostrarResultado(int aciertos, int total, int sinResponder) {
        marcarPestana(Herramienta.EXAMEN);
        int porcentaje = total == 0 ? 0 : Math.round(aciertos * 100f / total);
        lblPuntaje.setText(aciertos + " / " + total);
        lblPorcentaje.setText(porcentaje + " % de aciertos");
        String mensaje;
        if (porcentaje >= 90) {
            mensaje = "¡Excelente! Dominas el contenido del documento.";
        } else if (porcentaje >= 70) {
            mensaje = "¡Buen trabajo! Repasa los detalles que fallaste.";
        } else if (porcentaje >= 50) {
            mensaje = "Vas por buen camino. Te conviene repasar con las flashcards.";
        } else {
            mensaje = "Te recomendamos volver a leer el documento y practicar con las flashcards.";
        }
        if (sinResponder > 0) {
            mensaje += "\n(" + sinResponder + (sinResponder == 1 ? " pregunta quedó" : " preguntas quedaron")
                    + " sin responder.)";
        }
        lblMensajeResultado.setTexto(mensaje);
        mostrar(TARJETA_RESULTADO);
    }

    /**
     * Muestra un mapa mental o una infografía como esquema de texto desplazable.
     * @param herramienta {@link Herramienta#MAPA_MENTAL} o {@link Herramienta#INFOGRAFIA}
     */
    public void mostrarEsquema(Herramienta herramienta, String titulo, String esquema) {
        JPanel contenedor = herramienta == Herramienta.MAPA_MENTAL ? pnlContenedorMapa : pnlContenedorInfografia;
        contenedor.removeAll();
        PanelRedondeado tarjeta = new PanelRedondeado(new BorderLayout(0, 14), 18, p -> p.superficie, p -> p.borde);
        tarjeta.setBorder(new EmptyBorder(GestorTema.espacio(28), GestorTema.espacio(34), GestorTema.espacio(28),
                GestorTema.espacio(34)));
        JLabel lblTitulo = conTexto(new JLabel(titulo, new IconoVectorial(herramienta.icono, 22, p -> p.acento),
                JLabel.LEFT), p -> p.texto);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 20f));
        lblTitulo.setIconTextGap(10);
        TextoAjustable lblEsquema = conTexto(new TextoAjustable(esquema, GestorTema.fuente(Font.PLAIN, 15f), false),
                p -> p.texto);
        tarjeta.add(lblTitulo, BorderLayout.NORTH);
        tarjeta.add(lblEsquema, BorderLayout.CENTER);
        JPanel envoltura = new JPanel(new BorderLayout());
        envoltura.setOpaque(false);
        envoltura.setBorder(new EmptyBorder(GestorTema.espacio(24), GestorTema.espacio(28), GestorTema.espacio(24),
                GestorTema.espacio(28)));
        envoltura.add(tarjeta, BorderLayout.NORTH);
        JScrollPane scr = new JScrollPane(envoltura);
        scr.setOpaque(false);
        scr.getViewport().setOpaque(false);
        scr.setBorder(null);
        scr.setHorizontalScrollBarPolicy(JScrollPane.HORIZONTAL_SCROLLBAR_NEVER);
        ScrollBarModerno.aplicar(scr);
        contenedor.add(scr, BorderLayout.CENTER);
        contenedor.revalidate();
        marcarPestana(herramienta);
        mostrar(herramienta == Herramienta.MAPA_MENTAL ? TARJETA_MAPA : TARJETA_INFOGRAFIA);
    }

    public String getTarjetaVisible() {
        return tarjetaVisible;
    }

    public FlashcardView getFlashcardView() {
        return pnlFlashcards;
    }

    public ExamenView getExamenView() {
        return pnlExamen;
    }

    public JButton getBtnRepetirExamen() {
        return btnRepetirExamen;
    }
}
