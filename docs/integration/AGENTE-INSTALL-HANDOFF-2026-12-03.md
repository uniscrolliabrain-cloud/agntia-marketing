# Mini auditoría + campaña de instalación de agntia-marketing
Fecha 2026-12-03; inspección estática README/package.json; NO se han ejecutado builds ni instalado módulos.

## Evidencia y brechas específicas
monorepo packages/* apps/*, scripts pack:sdk y verify:pack, API/worker; 23 DONE,15 PARTIAL,4 BLOCKED declarados.
Acción prioritaria: Inspeccionar SDK existente, ejecutar pack/verify en sandbox; preparar instalación por paquete, no duplicar API; gates Postgres y proveedores.

## Oleadas y patchsets de Codex
P0: inspeccionar SHA main, ramas exclusivas, árbol, manifiestos, SDK, APIs, CI, permisos, tests y compatibilidad host solo lectura; enumerar archivos/hunks reales.
P1: reutilizar o crear manifest versionado con dominio, SOPs, capacidades y estado DECLARED/INSTALLED/CONNECTED/VERIFIED/ENABLED (sin capacidades falsas).
P2: construir o reparar paquete/SDK/adaptador HTTP y mecanismo idempotente consumible desde agente, trabajando solo aquí; si falta interfaz del padre, registrar bloqueo sin tocarlo.
P3: mapa por capacidad de Composio/MCP/API directa, scopes OAuth, cuentas manuales, secretos, límites, pruebas dry-run; adaptadores opt-in sin credenciales.
P4: pruebas de consumidor limpio, build, contratos, healthcheck, aislamiento tenant, fail-closed, efectos deshabilitados y rollback; reporte GO/NO_GO.

## Prompt de ejecución
Codex: realiza P0 primero y contrasta README con código; no dupliques paquetes, herramientas, conectores ni runtime. Propón hunks y patchsets con rutas antes de implementar. Ejecuta cambios seguros SOLO en agntia-marketing; agente es lectura exclusivamente. Documenta comandos reproducibles, evidencia, riesgos, y cualquier contrato requerido del padre. No despliegues ni habilites efectos reales. La instalación no implica habilitación.

## Macroturno de código · 2026-12-03

- Base inspeccionada: `79f46b9e72bd0d7e3ffcdf431cd22d8c03d0537b`.
- Paquete declarativo: `@agntia-install/agntia-marketing`, en `integration/agente-module`. Expone el manifiesto y calcula huellas de artefactos previamente construidos. El host conserva registro, identidad, permisos, auditoría y ejecución.
- Fuentes reutilizadas: `packages/sdk/src/tools.ts`, `packages/contracts/src/index.ts`.
- Estado: DECLARED. Pendientes las pruebas en consumidor aislado, la certificación y la decisión GO/NO_GO.
- Pendiente de integración: Usar el conjunto generado por pack:sdk. Aislar el consumidor de Branding hasta resolver los nombres @agntia/sdk y @agntia/contracts compartidos en el host.

### Conectores y acciones manuales

- **Plataformas publicitarias y analítica**. Proveedor, cuenta, scopes, permisos, secretos y prueba controlada se deben fijar con el operador tras elegir el adaptador. Estado DECLARED. Sin credenciales configuradas.

### Empaquetado y rollback

Construir el paquete declarativo con `npm pack ./integration/agente-module --ignore-scripts`. En el macroturno de verificación, instalar el tarball en un consumidor temporal e importar `@agntia-install/agntia-marketing`. Para revertir el ensayo, quitar la dependencia y restaurar el lockfile desde el punto de partida del consumidor. Los artefactos de servicio usan sus mecanismos nativos. La huella SHA-256 identifica bytes y requiere cotejo con procedencia fiable antes de instalar.

## Macroturno de verificación · 2026-12-03

- **GO condicionado.** Typecheck, 130 tests y verify:pack pasaron. 39 pruebas se omitieron. SDK y contratos importados en consumidor limpio.
- Base de campaña en GitHub: `f063323b8c703b87ee680b15488893625c2d6410`.
- Evidencia común: Empaquetado npm del módulo declarativo, instalación offline en un consumidor temporal, importación ESM, estados deshabilitados, huellas reproducibles con ficheros sintéticos, rechazo de entradas inválidas y retirada del paquete comprobados.
- Pendiente: Validar Postgres, permisos y proveedores. Aislar el conjunto npm para evitar colisión con Branding y Seguros.
- La calificación corresponde al alcance indicado. La integración con el registro y las autorizaciones de agente queda pendiente. Sin cambios de estado en el host, conectores reales ni despliegue.
