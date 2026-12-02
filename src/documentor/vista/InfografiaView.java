package documentor.vista;

import static documentor.vista.GestorTema.conTexto;

import documentor.vista.componentes.BotonEstilizado;
import documentor.vista.componentes.BotonEstilizado.Variante;
import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import documentor.vista.componentes.PanelRedondeado;
import documentor.vista.componentes.ScrollBarModerno;
import documentor.vista.componentes.TextoAjustable;
import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.Component;
import java.awt.Container;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.GradientPaint;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.GridLayout;
import java.awt.LayoutManager;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.util.Collections;
import java.util.List;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.Scrollable;
import javax.swing.border.EmptyBorder;

/**
 * Infografía como lámina de tarjetas (Sprint 5 · DM-94): encabezado con título y subtítulo,
 * datos clave (KPI), bloques de comparativa o pasos y la síntesis final. Se exporta a PNG
 * (imagen de la lámina) y a HTML imprimible (lo genera el Modelo).
 *
 * <p>Tarea DM-94 · área asignada: Ricardo Ambriz Ríos (RA).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class InfografiaView extends JPanel {

    private static final long serialVersionUID = 1L;
    private static final int ANCHO_LAMINA = 980;
    private static final Color[] COLORES_SECCION = {
        Color.decode("#3B82F6"), Color.decode("#22C55E"), Color.decode("#F59E0B"), Color.decode("#EC4899"),
        Color.decode("#8B5CF6"), Color.decode("#14B8A6")
    };

    /** Dato clave (KPI). */
    public static final class Dato {
        final String valor;
        final String etiqueta;

        public Dato(String valor, String etiqueta) {
            this.valor = valor;
            this.etiqueta = etiqueta;
        }
    }

    /** Bloque con título y viñetas. */
    public static final class Bloque {
        final String titulo;
        final List<String> puntos;

        public Bloque(String titulo, List<String> puntos) {
            this.titulo = titulo;
            this.puntos = puntos == null ? Collections.<String>emptyList() : puntos;
        }
    }

    private final JPanel pnlLamina;
    private final BotonEstilizado btnExportarPng;
    private final BotonEstilizado btnExportarHtml;

    public InfografiaView() {
        super(new BorderLayout());
        setOpaque(false);
        btnExportarPng = new BotonEstilizado("Exportar PNG", new IconoVectorial(Tipo.EXPORTAR, 14), Variante.SECUNDARIO);
        btnExportarPng.setToolTipText("Guardar la infografía como imagen PNG");
        btnExportarHtml = new BotonEstilizado("Exportar HTML", new IconoVectorial(Tipo.DOCUMENTO, 14), Variante.SECUNDARIO);
        btnExportarHtml.setToolTipText("Guardar una página HTML lista para imprimir o compartir");
        JLabel lblAyuda = conTexto(new JLabel("Síntesis visual del cuaderno"), p -> p.textoSecundario);
        lblAyuda.setFont(GestorTema.fuente(Font.PLAIN, 12f));
        JPanel pnlBotones = new JPanel(new FlowLayout(FlowLayout.RIGHT, 6, 0));
        pnlBotones.setOpaque(false);
        pnlBotones.add(btnExportarPng);
        pnlBotones.add(btnExportarHtml);
        JPanel pnlHerramientas = new JPanel(new BorderLayout());
        pnlHerramientas.setOpaque(false);
        pnlHerramientas.setBorder(new EmptyBorder(8, 14, 4, 14));
        pnlHerramientas.add(lblAyuda, BorderLayout.WEST);
        pnlHerramientas.add(pnlBotones, BorderLayout.EAST);

        pnlLamina = new LaminaAjustable();
        pnlLamina.setOpaque(false);
        pnlLamina.setLayout(new BoxLayout(pnlLamina, BoxLayout.Y_AXIS));

        JPanel pnlCentrado = new LaminaAjustable();
        pnlCentrado.setOpaque(false);
        pnlCentrado.setLayout(new CentradoHorizontal());
        pnlCentrado.add(pnlLamina);
        JScrollPane scr = new JScrollPane(pnlCentrado);
        scr.setOpaque(false);
        scr.getViewport().setOpaque(false);
        scr.setBorder(null);
        scr.setHorizontalScrollBarPolicy(JScrollPane.HORIZONTAL_SCROLLBAR_NEVER);
        scr.getVerticalScrollBar().setUnitIncrement(18);
        ScrollBarModerno.aplicar(scr);

        add(pnlHerramientas, BorderLayout.NORTH);
        add(scr, BorderLayout.CENTER);
    }

    /** Arma la lámina con los datos de la infografía. */
    public void mostrar(String titulo, String subtitulo, List<Dato> datos, List<Bloque> bloques, String conclusion) {
        pnlLamina.removeAll();
        int sep = GestorTema.espacio(16);
        pnlLamina.setBorder(new EmptyBorder(GestorTema.espacio(14), 0, GestorTema.espacio(24), 0));
        agregar(new Encabezado(titulo, subtitulo), sep);
        if (!datos.isEmpty()) {
            JPanel pnlDatos = new JPanel(new GridLayout(1, datos.size(), sep, 0));
            pnlDatos.setOpaque(false);
            for (Dato dato : datos) {
                pnlDatos.add(tarjetaDato(dato));
            }
            agregar(pnlDatos, sep);
        }
        JPanel pnlBloques = new JPanel(new GridLayout(0, bloques.size() == 1 ? 1 : 2, sep, sep));
        pnlBloques.setOpaque(false);
        for (int i = 0; i < bloques.size(); i++) {
            pnlBloques.add(tarjetaBloque(bloques.get(i), COLORES_SECCION[i % COLORES_SECCION.length]));
        }
        agregar(pnlBloques, sep);
        if (conclusion != null && !conclusion.trim().isEmpty()) {
            agregar(tarjetaConclusion(conclusion), 0);
        }
        GestorTema.aplicarTema(pnlLamina);
        revalidate();
        repaint();
    }

    private void agregar(JComponent componente, int separacion) {
        componente.setAlignmentX(Component.LEFT_ALIGNMENT);
        pnlLamina.add(componente);
        if (separacion > 0) {
            pnlLamina.add(Box.createVerticalStrut(separacion));
        }
    }

    private static PanelRedondeado tarjeta(LayoutManager layout) {
        PanelRedondeado tarjeta = new PanelRedondeado(layout, 16, p -> p.superficie, p -> p.borde);
        int v = GestorTema.espacio(18);
        int h = GestorTema.espacio(20);
        tarjeta.setBorder(new EmptyBorder(v, h, v, h));
        return tarjeta;
    }

    private static JComponent tarjetaDato(Dato dato) {
        PanelRedondeado tarjeta = tarjeta(new BorderLayout(0, 6));
        JLabel lblValor = conTexto(new JLabel(dato.valor), p -> p.acento);
        lblValor.setFont(GestorTema.fuente(Font.BOLD, 30f));
        TextoAjustable lblEtiqueta = conTexto(new TextoAjustable(dato.etiqueta, GestorTema.fuente(Font.PLAIN, 12.5f), false),
                p -> p.textoSecundario);
        tarjeta.add(lblValor, BorderLayout.NORTH);
        tarjeta.add(lblEtiqueta, BorderLayout.CENTER);
        return tarjeta;
    }

    private static JComponent tarjetaBloque(Bloque bloque, Color color) {
        PanelRedondeado tarjeta = new PanelRedondeado(new BorderLayout(0, 10), 16, p -> p.superficie, p -> p.borde) {
            private static final long serialVersionUID = 1L;

            @Override
            protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                Graphics2D g2 = (Graphics2D) g.create();
                GestorTema.prepararGraficos(g2);
                g2.setColor(color);
                g2.fill(new RoundRectangle2D.Double(18, 0, Math.min(90, getWidth() - 36), 4, 4, 4));
                g2.dispose();
            }
        };
        int v = GestorTema.espacio(18);
        int h = GestorTema.espacio(20);
        tarjeta.setBorder(new EmptyBorder(v + 4, h, v, h));
        JLabel lblTitulo = conTexto(new JLabel(bloque.titulo), p -> p.texto);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 15f));
        JPanel pnlPuntos = new JPanel();
        pnlPuntos.setOpaque(false);
        pnlPuntos.setLayout(new BoxLayout(pnlPuntos, BoxLayout.Y_AXIS));
        for (String punto : bloque.puntos) {
            TextoAjustable lblPunto = conTexto(new TextoAjustable("•  " + punto, GestorTema.fuente(Font.PLAIN, 13.5f), false),
                    p -> p.texto);
            lblPunto.setAlignmentX(Component.LEFT_ALIGNMENT);
            pnlPuntos.add(lblPunto);
            pnlPuntos.add(Box.createVerticalStrut(GestorTema.espacio(6)));
        }
        tarjeta.add(lblTitulo, BorderLayout.NORTH);
        tarjeta.add(pnlPuntos, BorderLayout.CENTER);
        return tarjeta;
    }

    private static JComponent tarjetaConclusion(String conclusion) {
        PanelRedondeado tarjeta = new PanelRedondeado(new BorderLayout(0, 6), 16, p -> GestorTema.mezclar(p.superficie,
                p.acento, 0.10f), p -> p.acento);
        int v = GestorTema.espacio(18);
        int h = GestorTema.espacio(22);
        tarjeta.setBorder(new EmptyBorder(v, h, v, h));
        JLabel lblTitulo = conTexto(new JLabel("SÍNTESIS"), p -> p.acento);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 12f));
        TextoAjustable lblTexto = conTexto(new TextoAjustable(conclusion, GestorTema.fuente(Font.PLAIN, 15.5f), false),
                p -> p.texto);
        tarjeta.add(lblTitulo, BorderLayout.NORTH);
        tarjeta.add(lblTexto, BorderLayout.CENTER);
        return tarjeta;
    }

    /** Banda superior con degradado del color de acento. */
    private static final class Encabezado extends JComponent {
        private static final long serialVersionUID = 1L;
        private final String titulo;
        private final String subtitulo;

        Encabezado(String titulo, String subtitulo) {
            this.titulo = titulo;
            this.subtitulo = subtitulo == null ? "" : subtitulo;
            setFont(GestorTema.fuente(Font.BOLD, 26f));
        }

        @Override
        public Dimension getPreferredSize() {
            int alto = getFontMetrics(getFont()).getHeight() + (subtitulo.isEmpty() ? 0
                    : getFontMetrics(GestorTema.fuente(Font.PLAIN, 14.5f)).getHeight() + 6) + 2 * GestorTema.espacio(26);
            return new Dimension(ANCHO_LAMINA, alto);
        }

        @Override
        public Dimension getMaximumSize() {
            return new Dimension(Integer.MAX_VALUE, getPreferredSize().height);
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            GestorTema.prepararGraficos(g2);
            GestorTema.Paleta p = GestorTema.actual();
            g2.setPaint(new GradientPaint(0, 0, p.acento, getWidth(), getHeight(), GestorTema.mezclar(p.acento,
                    Color.decode("#8B5CF6"), 0.55f)));
            g2.fill(new RoundRectangle2D.Double(0, 0, getWidth(), getHeight(), 20, 20));
            int x = GestorTema.espacio(28);
            int y = GestorTema.espacio(26) + g2.getFontMetrics(getFont()).getAscent();
            g2.setColor(Color.WHITE);
            g2.setFont(getFont());
            g2.drawString(MapaMentalView.partir(titulo, g2.getFontMetrics(), getWidth() - 2 * x, 1).get(0), x, y);
            if (!subtitulo.isEmpty()) {
                Font fuente = GestorTema.fuente(Font.PLAIN, 14.5f);
                g2.setFont(fuente);
                g2.setColor(new Color(255, 255, 255, 215));
                y += g2.getFontMetrics(getFont()).getDescent() + 6 + g2.getFontMetrics(fuente).getAscent();
                g2.drawString(MapaMentalView.partir(subtitulo, g2.getFontMetrics(), getWidth() - 2 * x, 1).get(0), x, y);
            }
            g2.dispose();
        }
    }

    // ------------------------------------------------------------------ Exportación

    public JButton getBtnExportarPng() {
        return btnExportarPng;
    }

    public JButton getBtnExportarHtml() {
        return btnExportarHtml;
    }

    /** Imagen de la lámina completa (aunque no quepa en la ventana). */
    public BufferedImage crearImagen(float escala) {
        int ancho = pnlLamina.getWidth() > 0 ? pnlLamina.getWidth() : ANCHO_LAMINA;
        pnlLamina.setSize(ancho, Integer.MAX_VALUE / 4);
        int alto = pnlLamina.getPreferredSize().height;
        pnlLamina.setSize(ancho, alto);
        acomodar(pnlLamina);
        int margen = 32;
        BufferedImage imagen = new BufferedImage(Math.round((ancho + 2 * margen) * escala),
                Math.round((alto + 2 * margen) * escala), BufferedImage.TYPE_INT_RGB);
        Graphics2D g2 = imagen.createGraphics();
        GestorTema.prepararGraficos(g2);
        g2.setColor(GestorTema.actual().fondo);
        g2.fillRect(0, 0, imagen.getWidth(), imagen.getHeight());
        g2.scale(escala, escala);
        g2.translate(margen, margen);
        pnlLamina.printAll(g2);
        g2.dispose();
        pnlLamina.revalidate();
        return imagen;
    }

    private static void acomodar(Component componente) {
        if (componente instanceof Container) {
            ((Container) componente).doLayout();
            for (Component hijo : ((Container) componente).getComponents()) {
                acomodar(hijo);
            }
        }
    }

    // ------------------------------------------------------------------ Distribución

    /** Panel que sigue el ancho del área visible (solo desplazamiento vertical). */
    private static class LaminaAjustable extends JPanel implements Scrollable {
        private static final long serialVersionUID = 1L;

        @Override
        public Dimension getPreferredScrollableViewportSize() {
            return getPreferredSize();
        }

        @Override
        public int getScrollableUnitIncrement(java.awt.Rectangle visible, int orientacion, int direccion) {
            return 18;
        }

        @Override
        public int getScrollableBlockIncrement(java.awt.Rectangle visible, int orientacion, int direccion) {
            return visible.height - 40;
        }

        @Override
        public boolean getScrollableTracksViewportWidth() {
            return true;
        }

        @Override
        public boolean getScrollableTracksViewportHeight() {
            return false;
        }
    }

    /** Centra la lámina con un ancho máximo y márgenes laterales. */
    private static final class CentradoHorizontal implements LayoutManager {
        @Override
        public void addLayoutComponent(String nombre, Component c) {
        }

        @Override
        public void removeLayoutComponent(Component c) {
        }

        @Override
        public Dimension preferredLayoutSize(Container padre) {
            Component hijo = padre.getComponent(0);
            int ancho = anchoHijo(padre);
            hijo.setSize(ancho, Short.MAX_VALUE);
            return new Dimension(ancho + 2 * margen(), hijo.getPreferredSize().height);
        }

        @Override
        public Dimension minimumLayoutSize(Container padre) {
            return new Dimension(0, 0);
        }

        @Override
        public void layoutContainer(Container padre) {
            Component hijo = padre.getComponent(0);
            int ancho = anchoHijo(padre);
            hijo.setSize(ancho, Short.MAX_VALUE);
            int alto = hijo.getPreferredSize().height;
            hijo.setBounds((padre.getWidth() - ancho) / 2, 0, ancho, alto);
        }

        private static int margen() {
            return GestorTema.espacio(24);
        }

        private static int anchoHijo(Container padre) {
            return Math.max(320, Math.min(ANCHO_LAMINA, padre.getWidth() - 2 * margen()));
        }
    }
}
