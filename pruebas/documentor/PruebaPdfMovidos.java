package documentor;

import documentor.modelo.ArchivoContexto;
import documentor.modelo.CuadernoEstudio;
import documentor.modelo.LectorDocumentos;
import documentor.modelo.ReferenciaContexto;
import documentor.modelo.SesionEstudio;
import documentor.modelo.persistencia.AlmacenLocalJson;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;

/**
 * DM-97 · Validación de PDF de contexto movidos o modificados en disco.
 * Área asignada: Uriel Martínez Zamora (UM). Escrita por Ángel Ismael.
 */
public final class PruebaPdfMovidos {

    private PruebaPdfMovidos() {
    }

    /** PDF mínimo válido (una página con texto) para no depender de archivos externos. */
    private static final String PDF_MINIMO = "%PDF-1.4\n"
            + "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
            + "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
            + "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R"
            + "/Resources<</Font<</F1 5 0 R>>>>>>endobj\n"
            + "4 0 obj<</Length 52>>stream\nBT /F1 18 Tf 20 100 Td (El modelo OSI tiene capas.) Tj ET\nendstream endobj\n"
            + "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n"
            + "trailer<</Root 1 0 R>>\n%%EOF\n";

    public static int ejecutar() throws Exception {
        Comprobador c = new Comprobador("PDF movidos (DM-97)");
        File dir = Files.createTempDirectory("pdfmovidos").toFile();
        File pdf = new File(dir, "guia.pdf");
        Files.write(pdf.toPath(), PDF_MINIMO.getBytes(StandardCharsets.ISO_8859_1));

        ArchivoContexto contexto = ArchivoContexto.crear(pdf, new LectorDocumentos());
        ReferenciaContexto referencia = ReferenciaContexto.desde(contexto);
        c.ok(referencia.revisarEstado() == ReferenciaContexto.Estado.DISPONIBLE, "PDF recién agregado: disponible");

        CuadernoEstudio cuaderno = CuadernoEstudio.crearNuevo("Con PDF");
        cuaderno.agregarContexto(referencia);
        AlmacenLocalJson almacen = new AlmacenLocalJson(new File(dir, "cuadernos"));
        almacen.guardar(cuaderno);
        ReferenciaContexto leida = almacen.cargar(cuaderno.getId()).getContextos().get(0);
        c.ok(leida.getRuta().equals(pdf.getAbsolutePath()) && leida.getTamanoBytes() == pdf.length(),
                "la referencia se guarda con ruta y tamaño");

        Thread.sleep(1100);   // algunos sistemas de archivos guardan la fecha con resolución de 1 s
        Files.write(pdf.toPath(), "% editado\n".getBytes(StandardCharsets.ISO_8859_1), StandardOpenOption.APPEND);
        c.ok(leida.revisarEstado() == ReferenciaContexto.Estado.MODIFICADO, "PDF editado: se detecta como modificado");

        File movido = new File(new File(dir, "otra_carpeta"), "guia.pdf");
        movido.getParentFile().mkdirs();
        Files.move(pdf.toPath(), movido.toPath(), StandardCopyOption.REPLACE_EXISTING);
        c.ok(leida.revisarEstado() == ReferenciaContexto.Estado.NO_ENCONTRADO, "PDF movido: no encontrado");

        // La sesión conserva el faltante para mostrar la alerta y lo vuelve a guardar
        SesionEstudio sesion = new SesionEstudio();
        List<ReferenciaContexto> faltantes = new ArrayList<>();
        faltantes.add(leida);
        sesion.abrirCuaderno(almacen.cargar(cuaderno.getId()), new ArrayList<ArchivoContexto>(), faltantes);
        sesion.volcarEnCuaderno();
        c.ok(sesion.getContextosFaltantes().size() == 1 && sesion.getCuaderno().getContextos().size() == 1,
                "el faltante sigue en el cuaderno hasta que el usuario lo quite o lo ubique");

        // «Ubicar»: se agrega el PDF en su nueva ruta y se quita el faltante
        sesion.agregarContexto(ArchivoContexto.crear(movido, new LectorDocumentos()));
        sesion.quitarContextoFaltante(0);
        sesion.volcarEnCuaderno();
        List<ReferenciaContexto> finales = sesion.getCuaderno().getContextos();
        c.ok(finales.size() == 1 && finales.get(0).getRuta().equals(movido.getAbsolutePath())
                && finales.get(0).revisarEstado() == ReferenciaContexto.Estado.DISPONIBLE,
                "después de ubicarlo, la referencia apunta a la nueva ruta");
        return c.terminar();
    }
}
