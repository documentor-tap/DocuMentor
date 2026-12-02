package documentor.modelo;

import java.io.BufferedWriter;
import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/**
 * Exporta flashcards o exámenes a archivos locales .txt o .csv usando {@link FileWriter} y,
 * desde la v1.2, la infografía a HTML imprimible.
 * Compatible con Java 8+: usa la codificación del sistema, como Excel y el Bloc de notas.
 */
public class ExportadorMaterial {

    public enum Formato {
        TXT, CSV;

        public static Formato desdeArchivo(File archivo) {
            return archivo.getName().toLowerCase(Locale.ROOT).endsWith(".csv") ? CSV : TXT;
        }
    }

    private static final DateTimeFormatter FORMATO_FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    public void exportarFlashcards(List<Flashcard> listaFlashcards, File destino, String nombreDocumento)
            throws IOException {
        Formato formato = Formato.desdeArchivo(destino);
        try (BufferedWriter escritor = new BufferedWriter(new FileWriter(destino))) {
            if (formato == Formato.CSV) {
                escritor.write('﻿');
                escribirLineaCsv(escritor, "Numero", "Pregunta", "Respuesta");
                for (int i = 0; i < listaFlashcards.size(); i++) {
                    Flashcard f = listaFlashcards.get(i);
                    escribirLineaCsv(escritor, String.valueOf(i + 1), f.getPregunta(), f.getRespuesta());
                }
            } else {
                escribirEncabezadoTxt(escritor, "FLASHCARDS", nombreDocumento, listaFlashcards.size());
                for (int i = 0; i < listaFlashcards.size(); i++) {
                    Flashcard f = listaFlashcards.get(i);
                    escritor.write("Tarjeta " + (i + 1));
                    escritor.newLine();
                    escritor.write("P: " + f.getPregunta());
                    escritor.newLine();
                    escritor.write("R: " + f.getRespuesta().replace("\n", "\n   "));
                    escritor.newLine();
                    escritor.newLine();
                }
            }
        }
    }

    public void exportarExamen(List<PreguntaExamen> listaPreguntas, File destino, String nombreDocumento)
            throws IOException {
        Formato formato = Formato.desdeArchivo(destino);
        try (BufferedWriter escritor = new BufferedWriter(new FileWriter(destino))) {
            if (formato == Formato.CSV) {
                escritor.write('﻿');
                escribirLineaCsv(escritor, "Numero", "Enunciado", "Opcion A", "Opcion B", "Opcion C", "Opcion D",
                        "Respuesta correcta", "Texto de la respuesta correcta");
                for (int i = 0; i < listaPreguntas.size(); i++) {
                    PreguntaExamen p = listaPreguntas.get(i);
                    List<String> o = p.getOpciones();
                    escribirLineaCsv(escritor, String.valueOf(i + 1), p.getEnunciado(), o.get(0), o.get(1), o.get(2),
                            o.get(3), String.valueOf(PreguntaExamen.letraOpcion(p.getIndiceCorrecto())), p.getOpcionCorrecta());
                }
            } else {
                escribirEncabezadoTxt(escritor, "EXAMEN", nombreDocumento, listaPreguntas.size());
                escritor.write("Las respuestas correctas van marcadas con [X].");
                escritor.newLine();
                escritor.newLine();
                for (int i = 0; i < listaPreguntas.size(); i++) {
                    PreguntaExamen p = listaPreguntas.get(i);
                    escritor.write((i + 1) + ". " + p.getEnunciado());
                    escritor.newLine();
                    for (int k = 0; k < p.getOpciones().size(); k++) {
                        boolean correcta = k == p.getIndiceCorrecto();
                        // Solo caracteres ASCII: se ven bien con cualquier codificación de FileWriter
                        escritor.write((correcta ? "  [X] " : "  [ ] ") + PreguntaExamen.letraOpcion(k) + ") "
                                + p.getOpciones().get(k) + (correcta ? "   <-- RESPUESTA CORRECTA" : ""));
                        escritor.newLine();
                    }
                    escritor.newLine();
                }
                escritor.write("CLAVE DE RESPUESTAS");
                escritor.newLine();
                for (int i = 0; i < listaPreguntas.size(); i++) {
                    PreguntaExamen pregunta = listaPreguntas.get(i);
                    escritor.write((i + 1) + ") " + PreguntaExamen.letraOpcion(pregunta.getIndiceCorrecto())
                            + "  " + pregunta.getOpcionCorrecta());
                    escritor.newLine();
                }
            }
        }
    }

    // ------------------------------------------------------------------ Sprint 5 (DM-95): infografía HTML

    /**
     * Escribe la infografía como página HTML autónoma (CSS incluido, sin recursos externos),
     * lista para abrir en el navegador o imprimir en PDF. Siempre UTF-8.
     */
    public void exportarInfografiaHtml(Infografia infografia, File destino, String nombreDocumento) throws IOException {
        java.nio.file.Files.write(destino.toPath(), infografiaHtml(infografia, nombreDocumento)
                .getBytes(StandardCharsets.UTF_8));
    }

    /** HTML de la infografía (separado para poder probarlo sin escribir archivos). */
    public String infografiaHtml(Infografia info, String nombreDocumento) {
        String[] colores = {"#3B82F6", "#22C55E", "#F59E0B", "#EC4899", "#8B5CF6", "#14B8A6"};
        StringBuilder h = new StringBuilder(4096);
        h.append("<!DOCTYPE html>\n<html lang=\"es\">\n<head>\n<meta charset=\"UTF-8\">\n")
                .append("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n")
                .append("<title>").append(html(info.getTitulo())).append(" · DocuMentor</title>\n<style>\n")
                .append("*{box-sizing:border-box}body{margin:0;padding:32px 16px;background:#F3F4F6;color:#111827;")
                .append("font-family:'Segoe UI',Inter,Helvetica,Arial,sans-serif}\n")
                .append(".lamina{max-width:980px;margin:0 auto}\n")
                .append(".encabezado{background:linear-gradient(120deg,#3B82F6,#7C6CF2);color:#fff;border-radius:18px;padding:28px 30px}\n")
                .append(".encabezado h1{margin:0;font-size:28px}.encabezado p{margin:8px 0 0;opacity:.88;font-size:15px}\n")
                .append(".datos{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px;margin:18px 0}\n")
                .append(".tarjeta{background:#fff;border:1px solid #D8DCE3;border-radius:16px;padding:18px 20px;break-inside:avoid}\n")
                .append(".valor{font-size:30px;font-weight:700;color:#2563EB}.etiqueta{color:#6B7280;font-size:13px;margin-top:4px}\n")
                .append(".bloques{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}\n")
                .append(".bloque h2{font-size:16px;margin:0 0 10px;padding-top:10px;border-top:4px solid var(--c)}\n")
                .append(".bloque ul{margin:0;padding-left:20px}.bloque li{margin:6px 0;line-height:1.45}\n")
                .append(".sintesis{margin-top:18px;background:#EEF4FF;border:1px solid #3B82F6}\n")
                .append(".sintesis b{color:#2563EB;font-size:12px;letter-spacing:.06em}.sintesis p{margin:6px 0 0;font-size:16px}\n")
                .append("footer{max-width:980px;margin:18px auto 0;color:#6B7280;font-size:12px}\n")
                .append("@media print{body{background:#fff;padding:0}.tarjeta{box-shadow:none}}\n")
                .append("</style>\n</head>\n<body>\n<main class=\"lamina\">\n")
                .append("<header class=\"encabezado\"><h1>").append(html(info.getTitulo())).append("</h1>");
        if (!info.getSubtitulo().isEmpty()) {
            h.append("<p>").append(html(info.getSubtitulo())).append("</p>");
        }
        h.append("</header>\n");
        if (!info.getDatosClave().isEmpty()) {
            h.append("<section class=\"datos\">\n");
            for (Infografia.DatoClave dato : info.getDatosClave()) {
                h.append("<div class=\"tarjeta\"><div class=\"valor\">").append(html(dato.getValor()))
                        .append("</div><div class=\"etiqueta\">").append(html(dato.getEtiqueta())).append("</div></div>\n");
            }
            h.append("</section>\n");
        }
        h.append("<section class=\"bloques\">\n");
        for (int i = 0; i < info.getSecciones().size(); i++) {
            Infografia.Seccion seccion = info.getSecciones().get(i);
            h.append("<article class=\"tarjeta bloque\" style=\"--c:").append(colores[i % colores.length])
                    .append("\"><h2>").append(html(seccion.getTitulo())).append("</h2><ul>");
            for (String punto : seccion.getPuntos()) {
                h.append("<li>").append(html(punto)).append("</li>");
            }
            h.append("</ul></article>\n");
        }
        h.append("</section>\n");
        if (!info.getConclusion().isEmpty()) {
            h.append("<section class=\"tarjeta sintesis\"><b>SÍNTESIS</b><p>").append(html(info.getConclusion()))
                    .append("</p></section>\n");
        }
        h.append("</main>\n<footer>Generado con DocuMentor v1.2 · ")
                .append(html(nombreDocumento == null ? "" : nombreDocumento)).append(" · ")
                .append(LocalDateTime.now().format(FORMATO_FECHA)).append("</footer>\n</body>\n</html>\n");
        return h.toString();
    }

    /** Escapa texto para HTML (evita que el contenido generado rompa o inyecte etiquetas). */
    static String html(String texto) {
        if (texto == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(texto.length() + 16);
        for (char c : texto.toCharArray()) {
            switch (c) {
                case '&':
                    sb.append("&amp;");
                    break;
                case '<':
                    sb.append("&lt;");
                    break;
                case '>':
                    sb.append("&gt;");
                    break;
                case '"':
                    sb.append("&quot;");
                    break;
                case '\'':
                    sb.append("&#39;");
                    break;
                default:
                    sb.append(c);
            }
        }
        return sb.toString();
    }

    private void escribirEncabezadoTxt(BufferedWriter escritor, String titulo, String nombreDocumento, int total)
            throws IOException {
        escritor.write("DocuMentor - " + titulo);
        escritor.newLine();
        escritor.write("Documento: " + nombreDocumento);
        escritor.newLine();
        escritor.write("Generado: " + LocalDateTime.now().format(FORMATO_FECHA) + "  |  Elementos: " + total);
        escritor.newLine();
        escritor.write("============================================================");
        escritor.newLine();
        escritor.newLine();
    }

    /**
     * FileWriter usa la codificación del sistema (en Windows suele ser windows-1252, que Excel
     * abre correctamente). Si el sistema usa UTF-8 se añade el BOM para que Excel lo detecte.
     */
    private void escribirMarcaUtf8(BufferedWriter escritor) throws IOException {
        if (StandardCharsets.UTF_8.equals(Charset.defaultCharset())) {
            escritor.write('\uFEFF');
        }
    }

    private void escribirLineaCsv(BufferedWriter escritor, String... campos) throws IOException {
        StringBuilder linea = new StringBuilder();
        for (int i = 0; i < campos.length; i++) {
            if (i > 0) {
                linea.append(',');
            }
            linea.append('"').append(campos[i].replace("\"", "\"\"")).append('"');
        }
        escritor.write(linea.toString());
        escritor.write("\r\n");
    }
}
