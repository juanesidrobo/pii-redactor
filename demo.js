'use strict';

const { redact } = require('./src/redact');

const ticket = `
Hola equipo, el cliente Juan Pérez escribió pidiendo que le confirmemos
su pedido. Su correo es juan.perez@clienteempresa.com y su teléfono de
contacto es +57 300 555 1234. Dijo que pagó con la tarjeta 4111 1111 1111
1111 y que no le ha llegado la confirmación. Pueden escribirle también a
soporte@clienteempresa.com en copia.
`.trim();

const result = redact(ticket);

console.log('\n--- TEXTO ENMASCARADO (esto es lo que sí ve el LLM) ---\n');
console.log(result.maskedText);

console.log('\n--- ENTIDADES DETECTADAS ---');
console.log(result.entitiesFound);
