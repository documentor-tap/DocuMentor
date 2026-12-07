# Plantillas de correo (Supabase Auth)

Correos en español que muestran un **código de 6 dígitos** en lugar de un enlace. La app de escritorio lo verifica
con `/auth/v1/verify`, así que no hace falta configurar Redirect URLs.

| Plantilla en Supabase (Authentication → Emails) | Asunto | Archivo |
|---|---|---|
| Confirm signup | `Tu código de verificación de DocuMentor` | `confirmar_registro.html` |
| Reset Password | `Tu código para restablecer la contraseña de DocuMentor` | `restablecer_contrasena.html` |

Copia el contenido del archivo en *Message body* y guarda. `{{ .Token }}` es el código y `{{ .Email }}` el correo.
