package documentor.modelo.persistencia;

import documentor.modelo.PreferenciasUsuario;
import documentor.modelo.ia.JsonSimple;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Guarda las {@link PreferenciasUsuario} en {@code ~/.documentor/preferencias.json}.
 * Si el archivo no existe o está dañado se usan los valores predeterminados.
 *
 * <p>Tarea DM-86 · área asignada: Ángel Ismael Rivera García (AR).</p>
 *
 * @author Ángel Ismael Rivera García
 */
public class AlmacenPreferencias {

    private final File archivo;

    public AlmacenPreferencias(File archivo) {
        this.archivo = archivo;
    }

    public static AlmacenPreferencias enCarpetaPredeterminada() {
        return new AlmacenPreferencias(new File(new File(System.getProperty("user.home"), ".documentor"),
                "preferencias.json"));
    }

    /** Nunca lanza excepción: ante cualquier problema devuelve las preferencias predeterminadas. */
    public synchronized PreferenciasUsuario cargar() {
        PreferenciasUsuario preferencias = new PreferenciasUsuario();
        if (!archivo.isFile()) {
            return preferencias;
        }
        try {
            Map<String, Object> mapa = ConvertidorCuaderno.comoMapa(JsonSimple.parsear(
                    new String(Files.readAllBytes(archivo.toPath()), StandardCharsets.UTF_8)));
            if (mapa != null) {
                preferencias.setTema(ConvertidorCuaderno.texto(mapa.get("tema")));
                Object escala = mapa.get("escalaFuente");
                preferencias.setEscalaFuente(escala instanceof Number ? ((Number) escala).doubleValue() : 1.0);
                preferencias.setDensidad(ConvertidorCuaderno.texto(mapa.get("densidad")));
                preferencias.setModeloPreferido(ConvertidorCuaderno.texto(mapa.get("modeloPreferido")));
                preferencias.setActualizadoEn(ConvertidorCuaderno.leerFecha(mapa.get("actualizadoEn"), 0L));
            }
        } catch (IOException | IllegalArgumentException e) {
            // archivo dañado: se usan los valores predeterminados
        }
        return preferencias;
    }

    public synchronized void guardar(PreferenciasUsuario preferencias) throws IOException {
        Map<String, Object> mapa = new LinkedHashMap<>();
        mapa.put("tema", preferencias.getTema());
        mapa.put("escalaFuente", preferencias.getEscalaFuente());
        mapa.put("densidad", preferencias.getDensidad());
        mapa.put("modeloPreferido", preferencias.getModeloPreferido());
        mapa.put("actualizadoEn", ConvertidorCuaderno.fecha(preferencias.getActualizadoEn()));
        File carpeta = archivo.getAbsoluteFile().getParentFile();
        if (carpeta != null && !carpeta.isDirectory() && !carpeta.mkdirs()) {
            throw new IOException("No se pudo crear la carpeta " + carpeta);
        }
        Files.write(archivo.toPath(), JsonSimple.serializar(mapa, true).getBytes(StandardCharsets.UTF_8));
    }
}
