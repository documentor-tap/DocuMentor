package documentor.vista;

import static documentor.vista.GestorTema.conFondo;
import static documentor.vista.GestorTema.conTexto;

import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.Component;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.util.function.Function;
import javax.swing.Icon;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.border.EmptyBorder;

/**
 * Barra de estado integrada en la ventana (Sprint 5 · v1.2). Reemplaza al título de Windows
 * como lugar donde se informa: conexión a OpenRouter y modelo activo, cuota gratuita restante,
 * último guardado local y estado de la sincronización con Supabase.
 *
 * <p>Tarea DM-89 · área asignada: Carlos Emiliano Salazar Alanis (CS).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class BarraEstadoView extends JPanel {

    private static final long serialVersionUID = 1L;

    /** Color del indicador de cada sección. */
    public enum Estado { CORRECTO, ATENCION, ERROR, INACTIVO }

    private final JLabel lblIA;
    private final JLabel lblCuota;
    private final JLabel lblGuardado;
    private final JLabel lblNube;

    public BarraEstadoView() {
        super(new BorderLayout());
        conFondo(this, p -> p.superficie);
        setBorder(new EmptyBorder(5, 16, 5, 16));

        lblIA = etiqueta("Simulador local", "Motor de IA que se usará para generar material");
        lblCuota = etiqueta("", "Peticiones gratuitas de OpenRouter que quedan hoy (se consulta sin gastar peticiones)");
        lblGuardado = etiqueta("Sin cambios por guardar", "Los cuadernos se guardan solos en ~/.documentor/cuadernos/");
        lblNube = etiqueta("Nube desactivada", "Respaldo opcional de cuadernos, puntajes y preferencias en Supabase");

        JPanel pnlIzquierda = new JPanel(new FlowLayout(FlowLayout.LEFT, 18, 0));
        pnlIzquierda.setOpaque(false);
        pnlIzquierda.add(lblIA);
        pnlIzquierda.add(lblCuota);
        JPanel pnlDerecha = new JPanel(new FlowLayout(FlowLayout.RIGHT, 18, 0));
        pnlDerecha.setOpaque(false);
        pnlDerecha.add(lblGuardado);
        pnlDerecha.add(lblNube);
        add(pnlIzquierda, BorderLayout.WEST);
        add(pnlDerecha, BorderLayout.EAST);

        mostrarIA("Simulador local (sin API key)", Estado.ATENCION);
        mostrarCuota(null);
        mostrarNube("Nube desactivada", Estado.INACTIVO);
    }

    private static JLabel etiqueta(String texto, String ayuda) {
        JLabel lbl = conTexto(new JLabel(texto), p -> p.textoSecundario);
        lbl.setFont(GestorTema.fuente(Font.PLAIN, 12f));
        lbl.setIconTextGap(6);
        lbl.setToolTipText(ayuda);
        return lbl;
    }

    @Override
    protected void paintComponent(Graphics g) {
        super.paintComponent(g);
        g.setColor(GestorTema.actual().borde);
        g.fillRect(0, 0, getWidth(), 1);
    }

    // ------------------------------------------------------------------ API para el Controlador

    /** Motor de IA: «OpenRouter · modelo» en línea o el simulador local. */
    public void mostrarIA(String texto, Estado estado) {
        lblIA.setText(texto);
        lblIA.setIcon(new Punto(colorDe(estado)));
    }

    /** @param texto p. ej. «Quedan 37 de 50 peticiones hoy», o {@code null} para ocultarlo */
    public void mostrarCuota(String texto) {
        lblCuota.setVisible(texto != null);
        lblCuota.setText(texto == null ? "" : texto);
        lblCuota.setIcon(texto == null ? null : new IconoVectorial(Tipo.RAYO, 13, p -> p.textoSecundario));
    }

    public void mostrarGuardado(String texto, Estado estado) {
        lblGuardado.setText(texto);
        lblGuardado.setIcon(new IconoVectorial(estado == Estado.ERROR ? Tipo.ALERTA : Tipo.GUARDAR, 13, colorDe(estado)));
    }

    public void mostrarNube(String texto, Estado estado) {
        lblNube.setText(texto);
        lblNube.setIcon(new IconoVectorial(Tipo.NUBE, 14, colorDe(estado)));
    }

    public String getTextoNube() {
        return lblNube.getText();
    }

    private static Function<GestorTema.Paleta, Color> colorDe(Estado estado) {
        switch (estado) {
            case CORRECTO:
                return p -> p.exito;
            case ATENCION:
                return p -> p.advertencia;
            case ERROR:
                return p -> p.peligro;
            default:
                return p -> p.textoSecundario;
        }
    }

    /** Indicador circular del estado de la IA. */
    private static final class Punto implements Icon {
        private final Function<GestorTema.Paleta, Color> color;

        Punto(Function<GestorTema.Paleta, Color> color) {
            this.color = color;
        }

        @Override
        public void paintIcon(Component c, Graphics g, int x, int y) {
            Graphics2D g2 = (Graphics2D) g.create();
            GestorTema.prepararGraficos(g2);
            g2.setColor(color.apply(GestorTema.actual()));
            g2.fillOval(x + 1, y + 1, 8, 8);
            g2.dispose();
        }

        @Override
        public int getIconWidth() {
            return 10;
        }

        @Override
        public int getIconHeight() {
            return 10;
        }
    }
}
