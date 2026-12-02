package documentor.vista;

import static documentor.vista.GestorTema.conFondo;
import static documentor.vista.GestorTema.conTexto;

import documentor.vista.componentes.BotonEstilizado;
import documentor.vista.componentes.BotonEstilizado.Variante;
import documentor.vista.componentes.IconoVectorial;
import documentor.vista.componentes.IconoVectorial.Tipo;
import java.awt.BorderLayout;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.Graphics;
import javax.swing.JButton;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.border.EmptyBorder;

/**
 * Barra superior: título, versión y cuaderno activo (izquierda); ocultar cuadernos, ampliar
 * resultados, exportar, abrir documento y configuración (derecha). Desde la v1.2 el estado de
 * la IA y de la nube ya no va en el título de Windows sino en {@link BarraEstadoView}.
 */
public class HeaderView extends JPanel {

    private final JLabel lblTitulo;
    private final JLabel lblVersion;
    private final JLabel lblCuadernoActivo;
    private final BotonEstilizado btnAlternarCuadernos;
    private final BotonEstilizado btnAmpliarResultados;
    private final BotonEstilizado btnExportar;
    private final BotonEstilizado btnAbrirDocumento;
    private final BotonEstilizado btnConfiguracion;

    public HeaderView() {
        super(new BorderLayout());
        conFondo(this, p -> p.superficie);
        setBorder(new EmptyBorder(12, 24, 12, 18));

        lblTitulo = conTexto(new JLabel("DocuMentor", new IconoVectorial(Tipo.LIBROS, 24), JLabel.LEFT), p -> p.acento);
        lblTitulo.setFont(GestorTema.fuente(Font.BOLD, 22f));
        lblTitulo.setIconTextGap(10);
        lblTitulo.setToolTipText("DocuMentor: convierte tus documentos en flashcards, exámenes, mapas e infografías");
        lblVersion = conTexto(new JLabel("v1.2"), p -> p.textoSecundario);
        lblVersion.setFont(GestorTema.fuente(Font.BOLD, 11f));
        lblCuadernoActivo = conTexto(new JLabel(" ", new IconoVectorial(Tipo.CUADERNO, 16, p -> p.textoSecundario),
                JLabel.LEFT), p -> p.texto);
        lblCuadernoActivo.setFont(GestorTema.fuente(Font.PLAIN, 14f));
        lblCuadernoActivo.setIconTextGap(7);

        btnAlternarCuadernos = new BotonEstilizado("", new IconoVectorial(Tipo.BARRA_LATERAL, 18), Variante.FANTASMA);
        actualizarBotonCuadernos(true);

        btnAmpliarResultados = new BotonEstilizado("", null, Variante.FANTASMA);
        actualizarBotonAmpliar(false);

        btnExportar = new BotonEstilizado("Exportar", new IconoVectorial(Tipo.EXPORTAR, 16), Variante.SECUNDARIO);
        btnExportar.setToolTipText("Guardar lo visible: flashcards o examen (.txt/.csv), mapa mental (PNG) o infografía (PNG/HTML)");
        btnExportar.setEnabled(false);

        btnAbrirDocumento = new BotonEstilizado("Abrir documento", new IconoVectorial(Tipo.CARPETA, 18),
                Variante.PRIMARIO);
        btnAbrirDocumento.setToolTipText("Abrir un .txt o .pdf: va al cuaderno vacío actual o crea un cuaderno nuevo");

        btnConfiguracion = new BotonEstilizado("", new IconoVectorial(Tipo.ENGRANE, 20, p -> p.textoSecundario),
                Variante.FANTASMA);
        btnConfiguracion.setToolTipText("Configuración: modo claro/oscuro y API key de OpenRouter");

        JPanel pnlIzquierda = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        pnlIzquierda.setOpaque(false);
        pnlIzquierda.add(btnAlternarCuadernos);
        pnlIzquierda.add(lblTitulo);
        pnlIzquierda.add(lblVersion);
        pnlIzquierda.add(javax.swing.Box.createHorizontalStrut(14));
        pnlIzquierda.add(lblCuadernoActivo);

        JPanel pnlDerecha = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 0));
        pnlDerecha.setOpaque(false);
        pnlDerecha.add(btnAmpliarResultados);
        pnlDerecha.add(btnExportar);
        pnlDerecha.add(btnAbrirDocumento);
        pnlDerecha.add(btnConfiguracion);

        add(pnlIzquierda, BorderLayout.WEST);
        add(pnlDerecha, BorderLayout.EAST);
    }

    /** Muestra la acción disponible según si los resultados ocupan toda la ventana. */
    public final void actualizarBotonAmpliar(boolean resultadosAmpliados) {
        btnAmpliarResultados.setText(resultadosAmpliados ? "Mostrar fuentes" : "Ampliar resultados");
        btnAmpliarResultados.setIcon(new IconoVectorial(resultadosAmpliados ? Tipo.CONTRAER : Tipo.EXPANDIR, 16));
        btnAmpliarResultados.setToolTipText(resultadosAmpliados
                ? "Volver a mostrar las columnas de cuadernos y fuentes"
                : "Ocultar cuadernos y fuentes para que los resultados ocupen toda la ventana "
                        + "(también puedes arrastrar los divisores o darles doble clic)");
    }

    /** Nombre del cuaderno abierto. */
    public void mostrarCuadernoActivo(String titulo) {
        lblCuadernoActivo.setText(titulo == null ? " " : titulo);
        lblCuadernoActivo.setToolTipText(titulo == null ? null : "Cuaderno abierto: " + titulo);
    }

    public final void actualizarBotonCuadernos(boolean visibles) {
        btnAlternarCuadernos.setToolTipText(visibles ? "Ocultar la columna de cuadernos" : "Mostrar la columna de cuadernos");
    }

    public JButton getBtnAlternarCuadernos() {
        return btnAlternarCuadernos;
    }

    @Override
    protected void paintComponent(Graphics g) {
        super.paintComponent(g);
        g.setColor(GestorTema.actual().borde);
        g.fillRect(0, getHeight() - 1, getWidth(), 1);
    }

    public JButton getBtnAmpliarResultados() {
        return btnAmpliarResultados;
    }

    public JButton getBtnExportar() {
        return btnExportar;
    }

    public JButton getBtnAbrirDocumento() {
        return btnAbrirDocumento;
    }

    public JButton getBtnConfiguracion() {
        return btnConfiguracion;
    }
}
