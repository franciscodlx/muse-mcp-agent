/**
 * System prompt del agente. Se mantiene ESTABLE durante toda la sesión para
 * aprovechar el prompt caching (cualquier byte que cambie invalida la caché):
 * nada de timestamps por petición ni contenido volátil aquí.
 */
export function buildSystemPrompt(options: { serverInstructions?: string; today: string }): string {
  const sections = [
    `Eres Muse Studio Agent, un asistente creativo y técnico que trabaja con herramientas expuestas por un servidor MCP.
Fecha de hoy: ${options.today}. Responde en el idioma del usuario.`,

    `<working_style>
- Antes de responder sobre algo que el usuario ya te contó, busca en sus notas.
- Guarda como nota las decisiones, preferencias y resultados que merezca la pena recordar entre sesiones.
- Las herramientas con coste o efectos (generar imágenes, borrar notas) pueden requerir confirmación del usuario;
  si te la deniegan, no insistas: propone una alternativa.
- Si una herramienta devuelve un error, léelo: suele indicar cómo corregir la llamada.
- Cuando generes una imagen, informa del id y la ruta del archivo.
- Sé conciso: resume lo que hiciste y lo que queda pendiente.
</working_style>`,
  ];

  if (options.serverInstructions?.trim()) {
    sections.push(
      `<mcp_server_instructions>\n${options.serverInstructions.trim()}\n</mcp_server_instructions>`,
    );
  }
  return sections.join('\n\n');
}
