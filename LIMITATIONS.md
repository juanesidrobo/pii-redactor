# Limitaciones

- La detección es de mejor esfuerzo y no garantiza capturar toda la PII.
- No se detectan nombres, direcciones postales ni organizaciones.
- Los documentos nacionales requieren contexto explícito.
- Los teléfonos locales dependen de `phoneCountry`.
- Los placeholders alterados no se restauran.
- Los placeholders restaurables duplicados son rechazados.
- Los mapas expiran y se consumen una sola vez.
- Redis es efímero: reiniciarlo elimina mapas pendientes.
- El rate limit es por proceso; no se admite escalado horizontal en esta beta.
- Los resultados del corpus sintético no equivalen a precisión sobre datos reales.
- El producto protege el tránsito hacia el LLM, pero n8n puede conservar inputs
  en su historial. El operador debe configurar cifrado, pruning y retención.
- La API no sustituye controles legales, de acceso, retención ni respuesta a
  incidentes del responsable del tratamiento.
