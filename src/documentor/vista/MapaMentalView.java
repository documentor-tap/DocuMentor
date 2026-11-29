package documentor.vista;

import static documentor.vista.GestorTema.conFondo;
import static documentor.vista.GestorTema.conTexto;

import documentor.vista.componentes.BotonEstilizado;
import documentor.vista.componentes.BotonEstilizado.Variante;
import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import java.awt.BasicStroke;
import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.Cursor;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.Point;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.event.MouseWheelEvent;
import java.awt.geom.AffineTransform;
import java.awt.geom.CubicCurve2D;
import java.awt.geom.Point2D;
import java.awt.geom.Rectangle2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import javax.swing.JButton;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.border.EmptyBorder;

/**
 * Mapa mental dibujado con {@code Graphics2D} (Sprint 5 · DM-91): nodo central, ramas a ambos
 * lados unidas con curvas Bézier, un color por rama, zoom con la rueda del ratón, arrastre para
 * moverse, clic en una rama para colapsar/expandir sus subtemas y exportación a PNG.
 *
 * <p>Tarea DM-91 · área asignada: Yolotl Yetzi Barrera Chávez (YB).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class MapaMentalView extends JPanel {

    private static final long serialVersionUID = 1L;

    /** Subtema (hoja) de una rama. */
    public static final class Hoja {
        final String titulo;
        final String detalle;

        public Hoja(String titulo, String detalle) {
            this.titulo = titulo;
            this.detalle = detalle == null ? "" : detalle;
        }
    }

    /** Rama principal con sus subtemas. */
    public static final class Rama {
        final String titulo;
        final List<Hoja> hojas;

        public Rama(String titulo, List<Hoja> hojas) {
            this.titulo = titulo;
            this.hojas = hojas == null ? Collections.<Hoja>emptyList() : hojas;
        }
    }

    /** Colores de las ramas (se repiten si hay más de ocho). */
    private static final Color[] COLORES_RAMA = {
        Color.decode("#3B82F6"), Color.decode("#22C55E"), Color.decode("#F59E0B"), Color.decode("#EC4899"),
        Color.decode("#8B5CF6"), Color.decode("#14B8A6"), Color.decode("#EF4444"), Color.decode("#0EA5E9")
    };
    private static final double ZOOM_MINIMO = 0.35;
    private static final double ZOOM_MAXIMO = 2.5;

    private final Lienzo lienzo = new Lienzo();
    private final BotonEstilizado btnAjustar;
    private final BotonEstilizado btnExpandirTodo;
    private final BotonEstilizado btnExportarPng;
    private final JLabel lblAyuda;

    private String titulo = "";
    private List<Rama> ramas = new ArrayList<>();
    private final Set<Integer> colapsadas = new HashSet<>();

    public MapaMentalView() {
        super(new BorderLayout());
        setOpaque(false);
        btnAjustar = new BotonEstilizado("Ajustar", new IconoVectorial(Tipo.EXPANDIR, 14), Variante.FANTASMA);
        btnAjustar.setToolTipText("Centrar y ajustar el mapa a la ventana (doble clic en un espacio vacío)");
        btnAjustar.addActionListener(e -> lienzo.ajustar());
        btnExpandirTodo = new BotonEstilizado("Expandir todo", new IconoVectorial(Tipo.MAS, 13), Variante.FANTASMA);
        btnExpandirTodo.setToolTipText("Mostrar los subtemas de todas las ramas");
        btnExpandirTodo.addActionListener(e -> {
            colapsadas.clear();
            lienzo.recalcular();
        });
        btnExportarPng = new BotonEstilizado("Exportar PNG", new IconoVectorial(Tipo.EXPORTAR, 14), Variante.SECUNDARIO);
        btnExportarPng.setToolTipText("Guardar el mapa mental completo como imagen PNG");
        lblAyuda = conTexto(new JLabel("Rueda: zoom · Arrastrar: mover · Clic en una rama: colapsar"), p -> p.textoSecundario);
        lblAyuda.setFont(GestorTema.fuente(Font.PLAIN, 12f));

        JPanel pnlHerramientas = new JPanel(new BorderLayout());
        pnlHerramientas.setOpaque(false);
        pnlHerramientas.setBorder(new EmptyBorder(8, 14, 4, 14));
        JPanel pnlBotones = new JPanel(new FlowLayout(FlowLayout.RIGHT, 6, 0));
        pnlBotones.setOpaque(false);
        pnlBotones.add(btnAjustar);
        pnlBotones.add(btnExpandirTodo);
        pnlBotones.add(btnExportarPng);
        pnlHerramientas.add(lblAyuda, BorderLayout.WEST);
        pnlHerramientas.add(pnlBotones, BorderLayout.EAST);

        add(pnlHerramientas, BorderLayout.NORTH);
        add(lienzo, BorderLayout.CENTER);
    }

    /** Muestra un mapa nuevo (se expanden todas las ramas y se ajusta a la ventana). */
    public void mostrar(String tituloCentral, List<Rama> nuevasRamas) {
        this.titulo = tituloCentral == null ? "" : tituloCentral;
        this.ramas = new ArrayList<>(nuevasRamas == null ? Collections.<Rama>emptyList() : nuevasRamas);
        colapsadas.clear();
        lienzo.recalcular();
        lienzo.ajustarCuandoTengaTamano();
    }

    public JButton getBtnExportarPng() {
        return btnExportarPng;
    }

    /**
     * Imagen del mapa completo (independiente del zoom y desplazamiento actuales).
     * @param escala 2 para una imagen nítida en pantallas de alta densidad o para imprimir
     */
    public BufferedImage crearImagen(float escala) {
        lienzo.recalcular();
        Rectangle2D limites = lienzo.limites();
        int margen = 48;
        int ancho = (int) Math.ceil((limites.getWidth() + 2 * margen) * escala);
        int alto = (int) Math.ceil((limites.getHeight() + 2 * margen) * escala);
        BufferedImage imagen = new BufferedImage(Math.max(1, ancho), Math.max(1, alto), BufferedImage.TYPE_INT_RGB);
        Graphics2D g2 = imagen.createGraphics();
        GestorTema.prepararGraficos(g2);
        g2.setColor(GestorTema.actual().fondo);
        g2.fillRect(0, 0, imagen.getWidth(), imagen.getHeight());
        g2.scale(escala, escala);
        g2.translate(margen - limites.getX(), margen - limites.getY());
        lienzo.dibujarMapa(g2);
        g2.dispose();
        return imagen;
    }

    // ------------------------------------------------------------------ Lienzo

    /** Nodo ya ubicado (coordenadas del mapa, con el centro en 0,0). */
    private static final class Nodo {
        final RoundRectangle2D caja;
        final List<String> lineas;
        final List<String> lineasDetalle;
        final Color color;
        final int nivel;          // 0 = centro, 1 = rama, 2 = hoja
        final int indiceRama;
        final boolean derecha;

        Nodo(RoundRectangle2D caja, List<String> lineas, List<String> lineasDetalle, Color color, int nivel,
             int indiceRama, boolean derecha) {
            this.caja = caja;
            this.lineas = lineas;
            this.lineasDetalle = lineasDetalle;
            this.color = color;
            this.nivel = nivel;
            this.indiceRama = indiceRama;
            this.derecha = derecha;
        }
    }

    private final class Lienzo extends JComponent {
        private static final long serialVersionUID = 1L;
        private final List<Nodo> nodos = new ArrayList<>();
        private final List<Nodo[]> conexiones = new ArrayList<>();
        private double zoom = 1;
        private double desplazamientoX;
        private double desplazamientoY;
        private Point inicioArrastre;
        private boolean ajustePendiente;

        Lienzo() {
            setOpaque(true);
            conFondo(this, p -> p.fondo);
            setCursor(Cursor.getPredefinedCursor(Cursor.MOVE_CURSOR));
            MouseAdapter raton = new MouseAdapter() {
                @Override
                public void mousePressed(MouseEvent e) {
                    inicioArrastre = e.getPoint();
                }

                @Override
                public void mouseDragged(MouseEvent e) {
                    if (inicioArrastre != null) {
                        desplazamientoX += e.getX() - inicioArrastre.x;
                        desplazamientoY += e.getY() - inicioArrastre.y;
                        inicioArrastre = e.getPoint();
                        repaint();
                    }
                }

                @Override
                public void mouseReleased(MouseEvent e) {
                    inicioArrastre = null;
                }

                @Override
                public void mouseClicked(MouseEvent e) {
                    Nodo nodo = nodoEn(e.getPoint());
                    if (nodo == null && e.getClickCount() == 2) {
                        ajustar();
                    } else if (nodo != null && nodo.nivel == 1 && e.getClickCount() == 1) {
                        if (!colapsadas.remove(nodo.indiceRama)) {
                            colapsadas.add(nodo.indiceRama);
                        }
                        recalcular();
                    }
                }

                @Override
                public void mouseMoved(MouseEvent e) {
                    Nodo nodo = nodoEn(e.getPoint());
                    setCursor(Cursor.getPredefinedCursor(nodo != null && nodo.nivel == 1 ? Cursor.HAND_CURSOR
                            : Cursor.MOVE_CURSOR));
                    setToolTipText(nodo == null ? null : tooltipDe(nodo));
                }

                @Override
                public void mouseWheelMoved(MouseWheelEvent e) {
                    double factor = Math.pow(1.12, -e.getPreciseWheelRotation());
                    double nuevo = Math.max(ZOOM_MINIMO, Math.min(ZOOM_MAXIMO, zoom * factor));
                    // zoom alrededor del cursor
                    double mx = (e.getX() - getWidth() / 2.0 - desplazamientoX) / zoom;
                    double my = (e.getY() - getHeight() / 2.0 - desplazamientoY) / zoom;
                    zoom = nuevo;
                    desplazamientoX = e.getX() - getWidth() / 2.0 - mx * zoom;
                    desplazamientoY = e.getY() - getHeight() / 2.0 - my * zoom;
                    repaint();
                }
            };
            addMouseListener(raton);
            addMouseMotionListener(raton);
            addMouseWheelListener(raton);
            addComponentListener(new java.awt.event.ComponentAdapter() {
                @Override
                public void componentResized(java.awt.event.ComponentEvent e) {
                    if (ajustePendiente && getWidth() > 0) {
                        ajustePendiente = false;
                        ajustar();
                    }
                }
            });
        }

        private String tooltipDe(Nodo nodo) {
            String texto = String.join(" ", nodo.lineas);
            if (!nodo.lineasDetalle.isEmpty()) {
                texto += ": " + String.join(" ", nodo.lineasDetalle);
            }
            if (nodo.nivel == 1) {
                int hojas = ramas.get(nodo.indiceRama).hojas.size();
                texto += colapsadas.contains(nodo.indiceRama) ? " (clic para mostrar " + hojas + " subtemas)"
                        : " (clic para ocultar los subtemas)";
            }
            return texto;
        }

        void ajustarCuandoTengaTamano() {
            if (getWidth() > 0 && getHeight() > 0) {
                ajustar();
            } else {
                ajustePendiente = true;
            }
        }

        /** Centra el mapa y elige el zoom para que quepa completo. */
        void ajustar() {
            Rectangle2D l = limites();
            if (getWidth() <= 0 || l.getWidth() <= 0) {
                return;
            }
            double margen = 40;
            zoom = Math.max(ZOOM_MINIMO, Math.min(1.25, Math.min((getWidth() - margen) / l.getWidth(),
                    (getHeight() - margen) / l.getHeight())));
            desplazamientoX = -l.getCenterX() * zoom;
            desplazamientoY = -l.getCenterY() * zoom;
            repaint();
        }

        Rectangle2D limites() {
            Rectangle2D limites = null;
            for (Nodo nodo : nodos) {
                Rectangle2D r = nodo.caja.getBounds2D();
                limites = limites == null ? r : limites.createUnion(r);
            }
            return limites == null ? new Rectangle2D.Double() : limites;
        }

        private Nodo nodoEn(Point punto) {
            try {
                Point2D enMapa = transformacion().createInverse().transform(punto, null);
                for (int i = nodos.size() - 1; i >= 0; i--) {
                    if (nodos.get(i).caja.contains(enMapa)) {
                        return nodos.get(i);
                    }
                }
            } catch (java.awt.geom.NoninvertibleTransformException e) {
                // zoom 0: no hay nodo
            }
            return null;
        }

        private AffineTransform transformacion() {
            AffineTransform t = new AffineTransform();
            t.translate(getWidth() / 2.0 + desplazamientoX, getHeight() / 2.0 + desplazamientoY);
            t.scale(zoom, zoom);
            return t;
        }

        // ---------- Distribución de los nodos

        void recalcular() {
            nodos.clear();
            conexiones.clear();
            if (titulo.isEmpty()) {
                repaint();
                return;
            }
            FontMetrics fmCentro = getFontMetrics(GestorTema.fuente(Font.BOLD, 17f));
            FontMetrics fmRama = getFontMetrics(GestorTema.fuente(Font.BOLD, 13.5f));
            FontMetrics fmHoja = getFontMetrics(GestorTema.fuente(Font.BOLD, 12.5f));
            FontMetrics fmDetalle = getFontMetrics(GestorTema.fuente(Font.PLAIN, 11.5f));
            int sepVertical = GestorTema.espacio(14);
            int sepRamas = GestorTema.espacio(30);

            List<String> lineasCentro = partir(titulo, fmCentro, 230, 3);
            Nodo centro = crearNodo(lineasCentro, Collections.<String>emptyList(), fmCentro, null, 0, 0, -1, true, 22, 16);
            nodos.add(centro);

            // Ramas alternadas: la primera mitad a la derecha, el resto a la izquierda
            int mitad = (ramas.size() + 1) / 2;
            for (int lado = 0; lado < 2; lado++) {
                boolean derecha = lado == 0;
                List<Integer> indices = new ArrayList<>();
                for (int i = 0; i < ramas.size(); i++) {
                    if ((i < mitad) == derecha) {
                        indices.add(i);
                    }
                }
                // Alto de cada subárbol para apilarlos centrados en y = 0
                List<List<String>> lineasRama = new ArrayList<>();
                List<List<Nodo>> hojasPorRama = new ArrayList<>();
                double[] altos = new double[indices.size()];
                double total = 0;
                for (int k = 0; k < indices.size(); k++) {
                    Rama rama = ramas.get(indices.get(k));
                    List<String> lineas = partir(rama.titulo, fmRama, 190, 3);
                    lineasRama.add(lineas);
                    double altoRama = alturaCaja(lineas.size(), 0, fmRama, fmDetalle, 12);
                    List<Nodo> hojas = new ArrayList<>();
                    double altoHojas = 0;
                    if (!colapsadas.contains(indices.get(k))) {
                        for (Hoja hoja : rama.hojas) {
                            List<String> lt = partir(hoja.titulo, fmHoja, 210, 2);
                            List<String> ld = partir(hoja.detalle, fmDetalle, 210, 2);
                            Nodo n = crearNodo(lt, ld, fmHoja, fmDetalle, 0, 0, indices.get(k), derecha, 12, 9);
                            hojas.add(n);
                            altoHojas += n.caja.getHeight() + sepVertical;
                        }
                        altoHojas = Math.max(0, altoHojas - sepVertical);
                    }
                    hojasPorRama.add(hojas);
                    altos[k] = Math.max(altoRama, altoHojas);
                    total += altos[k] + (k > 0 ? sepRamas : 0);
                }
                double y = -total / 2;
                for (int k = 0; k < indices.size(); k++) {
                    int indice = indices.get(k);
                    Color color = COLORES_RAMA[indice % COLORES_RAMA.length];
                    double centroY = y + altos[k] / 2;
                    double xRama = derecha ? centro.caja.getMaxX() + 70 : centro.caja.getMinX() - 70;
                    Nodo rama = crearNodo(lineasRama.get(k), Collections.<String>emptyList(), fmRama, null,
                            xRama, centroY, indice, derecha, 16, 11, color, 1);
                    nodos.add(rama);
                    conexiones.add(new Nodo[]{centro, rama});
                    List<Nodo> hojas = hojasPorRama.get(k);
                    double altoHojas = 0;
                    for (Nodo h : hojas) {
                        altoHojas += h.caja.getHeight() + sepVertical;
                    }
                    double yHoja = centroY - Math.max(0, altoHojas - sepVertical) / 2;
                    double xHoja = derecha ? rama.caja.getMaxX() + 56 : rama.caja.getMinX() - 56;
                    for (Nodo h : hojas) {
                        double w = h.caja.getWidth();
                        double hh = h.caja.getHeight();
                        RoundRectangle2D caja = new RoundRectangle2D.Double(derecha ? xHoja : xHoja - w, yHoja, w, hh, 14, 14);
                        Nodo ubicada = new Nodo(caja, h.lineas, h.lineasDetalle, color, 2, indice, derecha);
                        nodos.add(ubicada);
                        conexiones.add(new Nodo[]{rama, ubicada});
                        yHoja += hh + sepVertical;
                    }
                    y += altos[k] + sepRamas;
                }
            }
            repaint();
        }

        private double alturaCaja(int lineas, int lineasDetalle, FontMetrics fm, FontMetrics fmDetalle, int padV) {
            return lineas * fm.getHeight() + lineasDetalle * fmDetalle.getHeight() + 2 * padV;
        }

        private Nodo crearNodo(List<String> lineas, List<String> detalle, FontMetrics fm, FontMetrics fmDetalle,
                               double x, double y, int indiceRama, boolean derecha, int padH, int padV) {
            return crearNodo(lineas, detalle, fm, fmDetalle, x, y, indiceRama, derecha, padH, padV, null, indiceRama < 0 ? 0 : 2);
        }

        /** (x, y) = punto de anclaje: centro para el nodo central, borde interior para las ramas. */
        private Nodo crearNodo(List<String> lineas, List<String> detalle, FontMetrics fm, FontMetrics fmDetalle,
                               double x, double y, int indiceRama, boolean derecha, int padH, int padV, Color color,
                               int nivel) {
            double ancho = 0;
            for (String l : lineas) {
                ancho = Math.max(ancho, fm.stringWidth(l));
            }
            for (String l : detalle) {
                ancho = Math.max(ancho, fmDetalle.stringWidth(l));
            }
            ancho += 2 * padH;
            double alto = lineas.size() * fm.getHeight() + (fmDetalle == null ? 0 : detalle.size() * fmDetalle.getHeight())
                    + 2 * padV + (detalle.isEmpty() ? 0 : 3);
            double cx = nivel == 0 ? x - ancho / 2 : derecha ? x : x - ancho;
            double arco = nivel == 0 ? alto : 16;
            return new Nodo(new RoundRectangle2D.Double(cx, y - alto / 2, ancho, alto, arco, arco), lineas, detalle,
                    color, nivel, indiceRama, derecha);
        }

        // ---------- Pintura

        @Override
        protected void paintComponent(Graphics g) {
            super.paintComponent(g);
            Graphics2D g2 = (Graphics2D) g.create();
            GestorTema.prepararGraficos(g2);
            GestorTema.Paleta p = GestorTema.actual();
            g2.setColor(p.fondo);
            g2.fillRect(0, 0, getWidth(), getHeight());
            // cuadrícula de puntos discreta
            g2.setColor(GestorTema.conAlfa(p.borde, 90));
            int paso = Math.max(12, (int) Math.round(28 * zoom));
            int ox = (int) Math.round((getWidth() / 2.0 + desplazamientoX) % paso);
            int oy = (int) Math.round((getHeight() / 2.0 + desplazamientoY) % paso);
            for (int x = ox; x < getWidth(); x += paso) {
                for (int y = oy; y < getHeight(); y += paso) {
                    g2.fillRect(x, y, 2, 2);
                }
            }
            g2.transform(transformacion());
            dibujarMapa(g2);
            g2.dispose();
        }

        /** Dibuja conexiones y nodos (coordenadas del mapa). */
        void dibujarMapa(Graphics2D g2) {
            GestorTema.Paleta p = GestorTema.actual();
            for (Nodo[] c : conexiones) {
                Nodo origen = c[0];
                Nodo destino = c[1];
                double x1 = destino.derecha ? origen.caja.getMaxX() : origen.caja.getMinX();
                double y1 = origen.caja.getCenterY();
                double x2 = destino.derecha ? destino.caja.getMinX() : destino.caja.getMaxX();
                double y2 = destino.caja.getCenterY();
                double dx = (x2 - x1) * 0.55;
                g2.setColor(GestorTema.conAlfa(destino.color, destino.nivel == 1 ? 220 : 150));
                g2.setStroke(new BasicStroke(destino.nivel == 1 ? 3.2f : 2f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                g2.draw(new CubicCurve2D.Double(x1, y1, x1 + dx, y1, x2 - dx, y2, x2, y2));
            }
            for (Nodo nodo : nodos) {
                dibujarNodo(g2, nodo, p);
            }
        }

        private void dibujarNodo(Graphics2D g2, Nodo nodo, GestorTema.Paleta p) {
            Font fuente;
            Color fondo;
            Color texto;
            switch (nodo.nivel) {
                case 0:
                    fuente = GestorTema.fuente(Font.BOLD, 17f);
                    fondo = p.acento;
                    texto = Color.WHITE;
                    break;
                case 1:
                    fuente = GestorTema.fuente(Font.BOLD, 13.5f);
                    fondo = nodo.color;
                    texto = Color.WHITE;
                    break;
                default:
                    fuente = GestorTema.fuente(Font.BOLD, 12.5f);
                    fondo = p.superficie;
                    texto = p.texto;
            }
            // sombra suave
            g2.setColor(new Color(0, 0, 0, p.oscura ? 70 : 28));
            g2.fill(new RoundRectangle2D.Double(nodo.caja.getX() + 1.5, nodo.caja.getY() + 3, nodo.caja.getWidth(),
                    nodo.caja.getHeight(), nodo.caja.getArcWidth(), nodo.caja.getArcHeight()));
            g2.setColor(fondo);
            g2.fill(nodo.caja);
            if (nodo.nivel == 2) {
                g2.setColor(GestorTema.conAlfa(nodo.color, 200));
                g2.setStroke(new BasicStroke(1.6f));
                g2.draw(nodo.caja);
                g2.fill(new RoundRectangle2D.Double(nodo.derecha ? nodo.caja.getX() : nodo.caja.getMaxX() - 4,
                        nodo.caja.getY() + 6, 4, nodo.caja.getHeight() - 12, 4, 4));
            }
            FontMetrics fm = g2.getFontMetrics(fuente);
            double padV = nodo.nivel == 0 ? 16 : nodo.nivel == 1 ? 11 : 9;
            double y = nodo.caja.getY() + padV + fm.getAscent();
            g2.setFont(fuente);
            g2.setColor(texto);
            for (String linea : nodo.lineas) {
                double x = nodo.nivel == 2 ? nodo.caja.getX() + 12 : nodo.caja.getCenterX() - fm.stringWidth(linea) / 2.0;
                g2.drawString(linea, (float) x, (float) y);
                y += fm.getHeight();
            }
            if (!nodo.lineasDetalle.isEmpty()) {
                Font fuenteDetalle = GestorTema.fuente(Font.PLAIN, 11.5f);
                FontMetrics fmd = g2.getFontMetrics(fuenteDetalle);
                g2.setFont(fuenteDetalle);
                g2.setColor(p.textoSecundario);
                y += 3 - fm.getAscent() + fmd.getAscent();
                for (String linea : nodo.lineasDetalle) {
                    g2.drawString(linea, (float) (nodo.caja.getX() + 12), (float) y);
                    y += fmd.getHeight();
                }
            }
            if (nodo.nivel == 1 && colapsadas.contains(nodo.indiceRama)) {
                String marca = "+" + ramas.get(nodo.indiceRama).hojas.size();
                Font fuenteMarca = GestorTema.fuente(Font.BOLD, 11f);
                FontMetrics fmm = g2.getFontMetrics(fuenteMarca);
                double w = fmm.stringWidth(marca) + 10;
                double bx = nodo.derecha ? nodo.caja.getMaxX() + 6 : nodo.caja.getMinX() - 6 - w;
                double by = nodo.caja.getCenterY() - 9;
                g2.setColor(nodo.color);
                g2.fill(new RoundRectangle2D.Double(bx, by, w, 18, 18, 18));
                g2.setColor(Color.WHITE);
                g2.setFont(fuenteMarca);
                g2.drawString(marca, (float) (bx + 5), (float) (by + 13));
            }
        }
    }

    /** Parte un texto en líneas de hasta {@code ancho} píxeles (máximo {@code maxLineas}, con «…»). */
    static List<String> partir(String texto, FontMetrics fm, int ancho, int maxLineas) {
        List<String> lineas = new ArrayList<>();
        if (texto == null || texto.trim().isEmpty()) {
            return lineas;
        }
        StringBuilder actual = new StringBuilder();
        for (String palabra : texto.trim().split("\\s+")) {
            String prueba = actual.length() == 0 ? palabra : actual + " " + palabra;
            if (fm.stringWidth(prueba) <= ancho || actual.length() == 0) {
                actual.setLength(0);
                actual.append(prueba);
            } else {
                lineas.add(actual.toString());
                actual.setLength(0);
                actual.append(palabra);
            }
        }
        lineas.add(actual.toString());
        if (lineas.size() > maxLineas) {
            List<String> recortadas = new ArrayList<>(lineas.subList(0, maxLineas));
            String ultima = recortadas.get(maxLineas - 1);
            while (ultima.length() > 1 && fm.stringWidth(ultima + "…") > ancho) {
                ultima = ultima.substring(0, ultima.length() - 1);
            }
            recortadas.set(maxLineas - 1, ultima.trim() + "…");
            return recortadas;
        }
        return lineas;
    }
}
