import { normalizarTipoMoto } from '../utils/tipoMoto';
import './MotoSiluetaSVG.css';

const SISTEMAS = ['motor', 'transmision', 'frenos', 'encendido', 'cauchos'];
const TAU = Math.PI * 2;
const COLOR_NEUTRO = '#94a3b8';

const EJES = {
  'Baja cilindrada / Trabajo': { rear: 105, front: 355, axle: 185, r: 38 },
  'Scooter / Automática': { rear: 105, front: 355, axle: 190, r: 27 },
  'Enduro / Doble propósito': { rear: 100, front: 360, axle: 182, r: 42 },
  'Naked / Deportiva': { rear: 105, front: 355, axle: 185, r: 37 },
  'Alta cilindrada / Touring': { rear: 100, front: 360, axle: 185, r: 38 },
};

const HOTSPOTS = {
  'Baja cilindrada / Trabajo': {
    motor: { x: 258, y: 170 },
    transmision: { x: 196, y: 187 },
    frenos: { x: 352, y: 181 },
    encendido: { x: 255, y: 123 },
    cauchos: { x: 105, y: 185 },
  },
  'Scooter / Automática': {
    motor: { x: 210, y: 178 },
    transmision: { x: 162, y: 180 },
    frenos: { x: 355, y: 182 },
    encendido: { x: 240, y: 142 },
    cauchos: { x: 105, y: 190 },
  },
  'Enduro / Doble propósito': {
    motor: { x: 245, y: 165 },
    transmision: { x: 170, y: 180 },
    frenos: { x: 360, y: 168 },
    encendido: { x: 275, y: 128 },
    cauchos: { x: 100, y: 182 },
  },
  'Naked / Deportiva': {
    motor: { x: 245, y: 168 },
    transmision: { x: 175, y: 183 },
    frenos: { x: 355, y: 175 },
    encendido: { x: 275, y: 122 },
    cauchos: { x: 105, y: 185 },
  },
  'Alta cilindrada / Touring': {
    motor: { x: 248, y: 168 },
    transmision: { x: 172, y: 183 },
    frenos: { x: 360, y: 176 },
    encendido: { x: 290, y: 118 },
    cauchos: { x: 100, y: 185 },
  },
};

function springPath(x1, y1, x2, y2, turns = 6, amplitude = 2.6) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const px = -uy;
  const py = ux;
  const pasos = turns * 2;
  let d = `M ${x1} ${y1}`;

  for (let i = 1; i <= pasos; i += 1) {
    const t = i / (pasos + 1);
    const lado = (i % 2 === 0 ? 1 : -1) * amplitude;
    d += ` L ${x1 + ux * length * t + px * lado} ${y1 + uy * length * t + py * lado}`;
  }

  d += ` L ${x2} ${y2}`;
  return d;
}

function Aletas({ x1, x2, y, paso = 3.4, cantidad = 9 }) {
  return Array.from({ length: cantidad }, (_, indice) => (
    <line
      key={`aleta-${indice}`}
      x1={x1}
      y1={y + indice * paso}
      x2={x2}
      y2={y + indice * paso}
      className="moto-silueta__fine"
      style={{ strokeWidth: 0.85 }}
    />
  ));
}

function Wheel({
  cx,
  cy,
  r,
  spokes = 20,
  spokeWidth = 0.65,
  cross = 0.12,
  drum = true,
  disc = false,
  knobby = false,
  rimRatio = 0.7,
  hubRatio = 0.16,
}) {
  const rim = r * rimRatio;
  const hub = r * hubRatio;
  const radios = Array.from({ length: spokes }, (_, i) => {
    const angulo = (i / spokes) * TAU;
    return {
      x1: cx + Math.cos(angulo) * hub,
      y1: cy + Math.sin(angulo) * hub,
      x2: cx + Math.cos(angulo + cross) * rim,
      y2: cy + Math.sin(angulo + cross) * rim,
    };
  });
  const tornillos = Array.from({ length: 5 }, (_, i) => {
    const angulo = (i / 5) * TAU + 0.35;
    return {
      x: cx + Math.cos(angulo) * (hub + 3),
      y: cy + Math.sin(angulo) * (hub + 3),
    };
  });
  const perforaciones = Array.from({ length: 10 }, (_, i) => {
    const angulo = (i / 10) * TAU;
    return {
      x: cx + Math.cos(angulo) * (r * 0.46),
      y: cy + Math.sin(angulo) * (r * 0.46),
    };
  });
  const tacos = Array.from({ length: 24 }, (_, i) => {
    const angulo = (i / 24) * TAU;
    return {
      x1: cx + Math.cos(angulo) * (r + 0.5),
      y1: cy + Math.sin(angulo) * (r + 0.5),
      x2: cx + Math.cos(angulo) * (r + 4),
      y2: cy + Math.sin(angulo) * (r + 4),
    };
  });

  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className="moto-silueta__line" />
      <path
        d={`M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 M ${cx - r * 0.9} ${cy} a ${r * 0.9} ${r * 0.9} 0 1 0 ${2 * r * 0.9} 0 a ${r * 0.9} ${r * 0.9} 0 1 0 ${-2 * r * 0.9} 0`}
        fillRule="evenodd"
        className="moto-silueta__hatch-fill"
      />
      <circle cx={cx} cy={cy} r={r * 0.9} className="moto-silueta__fine" />
      <circle cx={cx} cy={cy} r={rim} className="moto-silueta__line" />
      <circle cx={cx} cy={cy} r={rim * 0.88} className="moto-silueta__fine" />
      {radios.map((radio, index) => (
        <g key={`radio-${index}`}>
          <line
            x1={radio.x1}
            y1={radio.y1}
            x2={radio.x2}
            y2={radio.y2}
            className="moto-silueta__fine"
            style={{ strokeWidth: spokeWidth }}
          />
          <circle cx={radio.x2} cy={radio.y2} r={0.55} className="moto-silueta__dot" />
        </g>
      ))}
      <circle cx={cx} cy={cy} r={hub} className="moto-silueta__line" />
      {drum && (
        <>
          <circle cx={cx} cy={cy} r={hub + 4} className="moto-silueta__fine" />
          {tornillos.map((tornillo, index) => (
            <circle key={`tornillo-${index}`} cx={tornillo.x} cy={tornillo.y} r={0.9} className="moto-silueta__dot" />
          ))}
        </>
      )}
      {disc && (
        <>
          <circle cx={cx} cy={cy} r={r * 0.52} className="moto-silueta__detail" strokeDasharray="2 3" />
          <circle cx={cx} cy={cy} r={r * 0.36} className="moto-silueta__fine" />
          {Array.from({ length: 5 }, (_, indice) => {
            const angulo = (indice / 5) * TAU + 0.4;
            return (
              <line
                key={`porta-disco-${indice}`}
                x1={cx + Math.cos(angulo) * hub}
                y1={cy + Math.sin(angulo) * hub}
                x2={cx + Math.cos(angulo) * (r * 0.52)}
                y2={cy + Math.sin(angulo) * (r * 0.52)}
                className="moto-silueta__fine"
              />
            );
          })}
          {perforaciones.map((punto, index) => (
            <circle key={`perf-${index}`} cx={punto.x} cy={punto.y} r={0.8} className="moto-silueta__dot" />
          ))}
        </>
      )}
      {knobby && tacos.map((taco, index) => (
        <line key={`taco-${index}`} x1={taco.x1} y1={taco.y1} x2={taco.x2} y2={taco.y2} className="moto-silueta__taco" />
      ))}
      <line
        x1={cx + Math.cos(-1.05) * (rim * 0.92)}
        y1={cy + Math.sin(-1.05) * (rim * 0.92)}
        x2={cx + Math.cos(-1.05) * (rim + 4)}
        y2={cy + Math.sin(-1.05) * (rim + 4)}
        className="moto-silueta__fine"
      />
      <circle
        cx={cx + Math.cos(-1.05) * (rim + 4)}
        cy={cy + Math.sin(-1.05) * (rim + 4)}
        r={1.2}
        className="moto-silueta__dot"
      />
    </g>
  );
}

function Cotas({ tipo }) {
  const eje = EJES[tipo] || EJES['Baja cilindrada / Trabajo'];
  const suelo = eje.axle + eje.r + 9;
  const izquierda = 22;
  const derecha = 438;
  const centro = 230;
  const alto = 26;
  const flechaInicio = 'url(#biela-arrow)';

  return (
    <g className="moto-silueta__dimensions" aria-hidden="true">
      <line x1={izquierda} y1={suelo} x2={derecha} y2={suelo} className="moto-silueta__dim" markerStart={flechaInicio} markerEnd={flechaInicio} />
      <line x1={izquierda} y1={alto} x2={derecha} y2={alto} className="moto-silueta__dim" markerStart={flechaInicio} markerEnd={flechaInicio} />
      <line x1={eje.rear} y1={alto + 4} x2={eje.rear} y2={suelo - 4} className="moto-silueta__dim" />
      <line x1={eje.front} y1={alto + 4} x2={eje.front} y2={suelo - 4} className="moto-silueta__dim" />
      <line x1={centro} y1={alto + 22} x2={centro} y2={alto + 120} className="moto-silueta__dim" markerStart={flechaInicio} markerEnd={flechaInicio} />

      <line x1={eje.rear} y1={alto + 10} x2={eje.front} y2={alto + 10} className="moto-silueta__dim" markerStart={flechaInicio} markerEnd={flechaInicio} />
      <line x1={eje.rear} y1={alto + 6} x2={eje.rear} y2={alto + 14} className="moto-silueta__dim" />
      <line x1={eje.front} y1={alto + 6} x2={eje.front} y2={alto + 14} className="moto-silueta__dim" />

      <path d={`M${eje.rear - 4} ${eje.axle} h8 M${eje.rear} ${eje.axle - 4} v8`} className="moto-silueta__dim" />
      <path d={`M${eje.front - 4} ${eje.axle} h8 M${eje.front} ${eje.axle - 4} v8`} className="moto-silueta__dim" />

      <text x={centro} y={alto - 6} textAnchor="middle" className="moto-silueta__dim-text">DIST-EJES</text>
      <text x={eje.rear} y={alto - 8} textAnchor="middle" className="moto-silueta__dim-text">EJE-TRAS</text>
      <text x={eje.front} y={alto - 8} textAnchor="middle" className="moto-silueta__dim-text">EJE-DEL</text>
      <text x={centro} y={alto + 18} textAnchor="middle" className="moto-silueta__dim-text">ALT-TANQUE</text>
      <text x={centro} y={suelo + 11} textAnchor="middle" className="moto-silueta__dim-text">BIELA · PLANO TÉCNICO</text>
      <text x={centro} y={suelo + 19} textAnchor="middle" className="moto-silueta__dim-text">20W-50 · CADENA / ARRASTRE</text>
    </g>
  );
}

function SiluetaTrabajo() {
  return (
    <g>
      <Wheel cx={105} cy={185} r={38} />
      <Wheel cx={355} cy={185} r={38} disc />

      <path d="M72 160 C 82 136, 120 130, 150 144" className="moto-silueta__line" />
      <path d="M76 164 C 88 144, 122 138, 148 150" className="moto-silueta__hatch-fill" />
      <path d="M318 168 C 334 158, 372 158, 390 170" className="moto-silueta__line" />
      <path d="M322 172 C 340 164, 370 164, 386 174" className="moto-silueta__fine" />

      <path d="M150 132 L188 126 L270 122 L330 112" className="moto-silueta__line" />
      <path d="M330 112 L312 142 L276 168" className="moto-silueta__line" />
      <path d="M188 126 L164 158 L128 178" className="moto-silueta__line" />
      <path d="M270 122 L242 166 L218 172" className="moto-silueta__fine" />
      <path d="M218 168 L105 185" className="moto-silueta__line" />
      <path d="M218 174 L105 191" className="moto-silueta__fine" />
      <path d="M164 158 L178 172" className="moto-silueta__fine" />

      <path d="M232 116 C 252 92, 300 92, 324 110 C 314 136, 270 144, 238 132 Z" className="moto-silueta__hatch-fill" />
      <path d="M232 116 C 252 92, 300 92, 324 110 C 314 136, 270 144, 238 132 Z" className="moto-silueta__line" />
      <path d="M240 118 C 258 100, 296 100, 316 112" className="moto-silueta__fine" />
      <ellipse cx={286} cy={100} rx={6} ry={2.6} className="moto-silueta__line" />
      <path d="M238 132 L238 140" className="moto-silueta__fine" />

      <path d="M162 124 C 186 112, 228 110, 252 118 L248 130 L170 134 Z" className="moto-silueta__hatch-fill" />
      <path d="M162 124 C 186 112, 228 110, 252 118 L248 130 L170 134 Z" className="moto-silueta__line" />
      <path d="M174 124 C 198 116, 226 116, 244 122" className="moto-silueta__fine" strokeDasharray="2 2" />

      <path d="M222 158 L286 158 L294 192 L216 192 Z" className="moto-silueta__hatch-fill" />
      <path d="M222 158 L286 158 L294 192 L216 192 Z" className="moto-silueta__line" />
      <circle cx={245} cy={176} r={13} className="moto-silueta__line" />
      <circle cx={245} cy={176} r={9} className="moto-silueta__fine" />
      <circle cx={245} cy={176} r={3} className="moto-silueta__dot" />
      <circle cx={279} cy={176} r={10} className="moto-silueta__line" />
      <circle cx={279} cy={176} r={6} className="moto-silueta__fine" />
      <path d="M232 158 L236 128 L268 128 L274 158" className="moto-silueta__line" />
      <rect x={236} y={120} width={36} height={9} rx={2} className="moto-silueta__line" />
      <Aletas x1={232} x2={274} y={124} paso={3.4} />
      <line x1={256} y1={120} x2={256} y2={112} className="moto-silueta__fine" />
      <circle cx={256} cy={111} r={1.8} className="moto-silueta__dot" />
      <path d="M256 108 C 252 102, 246 100, 240 104" className="moto-silueta__fine" />
      <rect x={272} y={136} width={14} height={17} rx={2} className="moto-silueta__line" />
      <ellipse cx={292} cy={144} rx={5.5} ry={10} className="moto-silueta__line" />
      <path d="M292 134 L292 154" className="moto-silueta__fine" />
      <path d="M276 153 L288 158" className="moto-silueta__fine" />
      <path d="M274 140 L278 142 L278 150 L274 152 Z" className="moto-silueta__fine" />
      <circle cx={279} cy={149} r={1.2} className="moto-silueta__dot" />
      <path d="M286 148 L292 150" className="moto-silueta__fine" />
      <path d="M268 138 L274 140" className="moto-silueta__fine" />

      {[
        [239, 125], [247, 125], [255, 125], [263, 125],
        [228, 163], [228, 181], [282, 163], [282, 181], [250, 188],
      ].map(([x, y], indice) => (
        <circle key={`trabajo-tornillo-${indice}`} cx={x} cy={y} r={0.9} className="moto-silueta__dot" />
      ))}
      <path d="M236 158 L236 130 M274 158 L274 130" className="moto-silueta__fine" />
      <path d="M240 190 L234 190 M258 190 L252 190" className="moto-silueta__fine" />
      <rect x={190} y={132} width={24} height={13} rx={2} className="moto-silueta__line" />
      <path d="M194 136 L210 136 M194 141 L210 141" className="moto-silueta__fine" />
      <circle cx={194} cy={134} r={1} className="moto-silueta__dot" />
      <circle cx={210} cy={134} r={1} className="moto-silueta__dot" />
      <path d="M214 138 C 220 134, 224 132, 232 132" className="moto-silueta__fine" />
      <rect x={142} y={150} width={9} height={20} rx={2} className="moto-silueta__line" />
      <path d="M146 154 L146 166" className="moto-silueta__fine" />
      <path d="M151 156 L158 160" className="moto-silueta__fine" />

      <path d="M238 152 C 220 170, 198 188, 174 192 L 138 194" className="moto-silueta__line" />
      <path d="M236 156 C 218 174, 198 192, 174 196 L 138 198" className="moto-silueta__fine" />
      <path d="M138 188 L106 184 L100 192 L136 200 Z" className="moto-silueta__line" />
      <path d="M108 187 L134 196" className="moto-silueta__fine" />
      <path d="M104 190 L132 199" className="moto-silueta__fine" />
      <path d="M124 186 L118 196" className="moto-silueta__fine" />
      <path d="M118 187 L112 197" className="moto-silueta__fine" />
      {[0, 1, 2, 3, 4].map((indice) => (
        <circle key={`escape-perf-${indice}`} cx={108 + indice * 5} cy={193} r={0.8} className="moto-silueta__dot" />
      ))}
      <path d="M166 184 C 188 178, 208 174, 228 168" className="moto-silueta__fine" strokeDasharray="2 2" />
      <path d="M172 178 L168 184" className="moto-silueta__fine" />

      <path d="M330 112 L338 142 L355 185" className="moto-silueta__line" />
      <path d="M330 112 L346 142 L362 185" className="moto-silueta__line" />
      <path d="M334 122 C 338 128, 336 132, 340 136 C 344 140, 342 144, 346 148" className="moto-silueta__fine" />
      <path d="M338 142 L355 185" className="moto-silueta__fine" />
      <path d="M346 142 L362 185" className="moto-silueta__fine" />

      <circle cx={342} cy={108} r={13} className="moto-silueta__line" />
      <circle cx={342} cy={108} r={9} className="moto-silueta__fine" />
      <path d="M330 102 C 336 94, 350 94, 356 103" className="moto-silueta__line" />
      <path d="M330 104 L316 110" className="moto-silueta__fine" />
      <path d="M330 104 L310 96 L348 88" className="moto-silueta__line" />
      <path d="M344 88 L348 74" className="moto-silueta__fine" />
      <ellipse cx={348} cy={72} rx={4} ry={2} className="moto-silueta__line" />
      <path d="M310 96 L300 98" className="moto-silueta__fine" />
      <path d="M342 120 C 350 132, 352 150, 356 166" className="moto-silueta__fine" strokeDasharray="2 2.4" />
      <rect x={350} y={162} width={7} height={17} rx={2} className="moto-silueta__line" />
      <path d="M352 166 L355 166 M352 171 L355 171 M352 176 L355 176" className="moto-silueta__fine" />
      <path d="M356 160 L362 162" className="moto-silueta__fine" />
      <path d="M334 120 C 344 124, 348 130, 350 138" className="moto-silueta__fine" />

      <path d={springPath(180, 128, 134, 176, 6, 2.4)} className="moto-silueta__fine" />
      <path d="M182 126 L136 174" className="moto-silueta__fine" />
      <path d={springPath(192, 126, 146, 174, 6, 2.4)} className="moto-silueta__fine" />
      <path d="M194 124 L148 172" className="moto-silueta__fine" />

      <path d="M282 178 L122 185" className="moto-silueta__line" />
      <path d="M282 182 L122 189" className="moto-silueta__fine" />
      <path d="M280 180 L124 187" className="moto-silueta__detail" strokeDasharray="1.6 2.2" />
      <circle cx={105} cy={185} r={16} className="moto-silueta__fine" />
      <circle cx={282} cy={180} r={7} className="moto-silueta__fine" />
      <circle cx={282} cy={180} r={2} className="moto-silueta__dot" />
      <path d="M218 192 L196 220" className="moto-silueta__fine" />
      <path d="M196 220 L184 220" className="moto-silueta__fine" />
      <path d="M194 218 L184 218" className="moto-silueta__fine" />

      <path d="M142 120 L124 114 L116 128" className="moto-silueta__line" />
      <circle cx={120} cy={130} r={4} className="moto-silueta__line" />
    </g>
  );
}

function SiluetaScooter() {
  return (
    <g>
      <Wheel cx={105} cy={190} r={27} spokes={5} spokeWidth={2.2} cross={0} drum={false} rimRatio={0.58} hubRatio={0.2} />
      <Wheel cx={355} cy={190} r={27} spokes={5} spokeWidth={2.2} cross={0} drum={false} rimRatio={0.58} hubRatio={0.2} disc />

      <path d="M150 184 L286 184" className="moto-silueta__line" />
      <path d="M154 180 L282 180" className="moto-silueta__fine" />
      <path d="M152 184 L162 190 L276 190 L286 184" className="moto-silueta__hatch-fill" />
      <path d="M286 180 L296 148 L310 132" className="moto-silueta__line" />

      <path d="M300 96 C 324 104, 330 140, 320 182 L288 184 C 280 144, 286 114, 300 96 Z" className="moto-silueta__hatch-fill" />
      <path d="M300 96 C 324 104, 330 140, 320 182 L288 184 C 280 144, 286 114, 300 96 Z" className="moto-silueta__line" />
      <path d="M306 104 C 322 116, 324 146, 316 174" className="moto-silueta__fine" />
      <path d="M304 88 C 324 86, 336 96, 338 112" className="moto-silueta__line" />
      <circle cx={308} cy={120} r={7} className="moto-silueta__line" />
      <circle cx={308} cy={120} r={4} className="moto-silueta__fine" />

      <path d="M148 120 C 174 104, 242 102, 292 114 C 310 120, 310 134, 294 142 L158 144 C 146 138, 140 128, 148 120 Z" className="moto-silueta__hatch-fill" />
      <path d="M148 120 C 174 104, 242 102, 292 114 C 310 120, 310 134, 294 142 L158 144 C 146 138, 140 128, 148 120 Z" className="moto-silueta__line" />
      <path d="M160 124 C 188 112, 244 112, 284 120" className="moto-silueta__fine" strokeDasharray="2 2" />

      <path d="M116 158 C 132 146, 158 148, 178 158 L192 190 L126 194 Z" className="moto-silueta__hatch-fill" />
      <path d="M116 158 C 132 146, 158 148, 178 158 L192 190 L126 194 Z" className="moto-silueta__line" />
      <path d="M140 164 L180 160 L190 188 L134 192 Z" className="moto-silueta__line" />
      <path d="M148 166 L182 163" className="moto-silueta__fine" />
      <path d="M150 172 L184 169" className="moto-silueta__fine" />
      <path d="M152 178 L186 175" className="moto-silueta__fine" />
      <path d="M154 184 L188 181" className="moto-silueta__fine" />
      <circle cx={208} cy={178} r={13} className="moto-silueta__line" />
      <circle cx={208} cy={178} r={7} className="moto-silueta__fine" />

      <path d="M226 146 L246 158 L248 174" className="moto-silueta__line" />
      <path d="M230 152 L242 162" className="moto-silueta__fine" />
      <path d="M330 100 L348 108 L338 120" className="moto-silueta__line" />
      <path d="M338 120 L355 190" className="moto-silueta__line" />
      <path d="M344 120 L361 190" className="moto-silueta__fine" />
      <path d="M340 118 L330 108" className="moto-silueta__fine" />
      <path d="M344 102 L350 90" className="moto-silueta__fine" />
      <ellipse cx={350} cy={88} rx={4} ry={2} className="moto-silueta__line" />

      <path d="M318 174 C 332 166, 372 166, 386 176" className="moto-silueta__line" />
      <path d="M78 176 C 92 164, 122 164, 136 174" className="moto-silueta__line" />
      <path d="M192 188 C 166 196, 136 196, 116 190" className="moto-silueta__line" />
      <path d="M112 168 L128 164" className="moto-silueta__fine" />
      <path d="M118 176 L132 172" className="moto-silueta__fine" />
      <path d="M196 192 L184 220" className="moto-silueta__fine" />
    </g>
  );
}

function SiluetaEnduro() {
  return (
    <g>
      <Wheel cx={100} cy={182} r={42} knobby spokes={20} disc />
      <Wheel cx={360} cy={182} r={42} knobby spokes={20} disc />

      <path d="M322 92 C 348 78, 382 84, 400 108 C 382 104, 354 104, 336 114 Z" className="moto-silueta__hatch-fill" />
      <path d="M322 92 C 348 78, 382 84, 400 108 C 382 104, 354 104, 336 114 Z" className="moto-silueta__line" />
      <path d="M60 122 C 80 100, 122 102, 148 118" className="moto-silueta__line" />
      <path d="M64 126 C 84 108, 120 110, 144 122" className="moto-silueta__hatch-fill" />

      <path d="M330 108 L352 146 L360 182" className="moto-silueta__line" />
      <path d="M342 104 L364 146 L372 182" className="moto-silueta__line" />
      <path d="M334 120 C 340 126, 338 130, 344 134 C 350 138, 348 142, 354 146" className="moto-silueta__fine" />
      <path d="M344 104 L352 182" className="moto-silueta__fine" />

      <path d="M326 80 L352 72 L366 88" className="moto-silueta__line" />
      <path d="M330 76 L342 72" className="moto-silueta__fine" />
      <path d="M350 72 L356 58" className="moto-silueta__fine" />
      <ellipse cx={356} cy={56} rx={4} ry={2} className="moto-silueta__line" />

      <path d="M236 120 C 256 104, 290 104, 308 116 C 300 136, 262 142, 240 134 Z" className="moto-silueta__hatch-fill" />
      <path d="M236 120 C 256 104, 290 104, 308 116 C 300 136, 262 142, 240 134 Z" className="moto-silueta__line" />
      <path d="M244 120 C 260 110, 286 110, 300 118" className="moto-silueta__fine" />

      <path d="M160 118 L238 112 L258 120" className="moto-silueta__line" />
      <path d="M150 122 L238 116" className="moto-silueta__hatch-fill" />
      <path d="M128 118 L160 118" className="moto-silueta__line" />
      <path d="M148 124 L196 124 L214 136" className="moto-silueta__fine" />

      <path d="M120 182 L218 168" className="moto-silueta__line" />
      <path d="M120 188 L218 174" className="moto-silueta__fine" />
      <path d="M164 122 L126 172" className="moto-silueta__line" />
      <path d={springPath(164, 124, 128, 170, 7, 2.5)} className="moto-silueta__fine" />

      <path d="M222 150 L272 150 L280 178 L216 178 Z" className="moto-silueta__hatch-fill" />
      <path d="M222 150 L272 150 L280 178 L216 178 Z" className="moto-silueta__line" />
      <path d="M232 150 L236 124 L260 124 L266 150" className="moto-silueta__line" />
      <Aletas x1={230} x2={264} y={128} paso={3.2} />
      <circle cx={236} cy={126} r={0.9} className="moto-silueta__dot" />
      <circle cx={260} cy={126} r={0.9} className="moto-silueta__dot" />
      <circle cx={250} cy={165} r={7} className="moto-silueta__fine" />
      <path d="M216 178 L208 186 L282 186 L280 178" className="moto-silueta__line" />

      <path d="M272 152 C 300 136, 324 132, 350 142" className="moto-silueta__line" />
      <path d="M274 158 C 302 142, 324 138, 348 148" className="moto-silueta__fine" />
      <path d="M348 138 L374 144 L370 154 L346 150 Z" className="moto-silueta__line" />
      <path d="M350 142 L370 148" className="moto-silueta__fine" />

      <path d="M272 180 L118 184" className="moto-silueta__line" />
      <path d="M272 184 L118 188" className="moto-silueta__fine" />
      <circle cx={100} cy={182} r={16} className="moto-silueta__fine" />
      <path d="M218 178 L196 218" className="moto-silueta__fine" />
      <path d="M196 218 L182 218" className="moto-silueta__fine" />
      <path d="M348 158 L360 182" className="moto-silueta__fine" />
    </g>
  );
}

function SiluetaNaked() {
  return (
    <g>
      <Wheel cx={105} cy={185} r={37} spokes={20} disc />
      <Wheel cx={355} cy={185} r={37} spokes={20} disc />

      <path d="M232 112 C 258 90, 306 92, 326 112 C 318 140, 270 148, 242 136 Z" className="moto-silueta__hatch-fill" />
      <path d="M232 112 C 258 90, 306 92, 326 112 C 318 140, 270 148, 242 136 Z" className="moto-silueta__line" />
      <path d="M242 114 C 262 100, 296 100, 314 112" className="moto-silueta__fine" />
      <path d="M252 122 C 270 132, 292 132, 308 122" className="moto-silueta__fine" />
      <path d="M246 130 C 264 138, 288 138, 302 130" className="moto-silueta__fine" />

      <path d="M162 98 L230 108 L212 124 L156 114 Z" className="moto-silueta__hatch-fill" />
      <path d="M162 98 L230 108 L212 124 L156 114 Z" className="moto-silueta__line" />
      <path d="M162 108 L232 116 L246 124" className="moto-silueta__line" />

      <path d="M318 116 L278 128 L242 144 L206 132" className="moto-silueta__line" />
      <path d="M318 116 L300 148 L262 166 L216 166" className="moto-silueta__line" />
      <path d="M206 132 L216 166" className="moto-silueta__fine" />
      <path d="M242 144 L262 166" className="moto-silueta__fine" />
      <path d="M278 128 L262 166" className="moto-silueta__fine" />
      <path d="M216 166 L105 185" className="moto-silueta__line" />
      <path d="M216 172 L105 191" className="moto-silueta__fine" />
      <path d="M172 126 L132 172" className="moto-silueta__line" />
      <path d={springPath(226, 154, 172, 178, 7, 2.2)} className="moto-silueta__fine" />

      <path d="M214 150 L270 150 L278 184 L208 184 Z" className="moto-silueta__hatch-fill" />
      <path d="M214 150 L270 150 L278 184 L208 184 Z" className="moto-silueta__line" />
      <path d="M224 150 L228 126 L256 126 L262 150" className="moto-silueta__line" />
      <Aletas x1={218} x2={274} y={156} paso={2.8} />
      <circle cx={244} cy={170} r={9} className="moto-silueta__fine" />
      <circle cx={244} cy={170} r={3} className="moto-silueta__dot" />

      <path d="M272 174 C 292 164, 308 160, 326 164" className="moto-silueta__line" />
      <path d="M274 180 C 294 170, 308 166, 324 170" className="moto-silueta__fine" />
      <path d="M322 158 L342 162 L338 172 L320 168 Z" className="moto-silueta__line" />

      <path d="M318 116 L338 144 L355 185" className="moto-silueta__line" />
      <path d="M318 116 L350 144 L362 185" className="moto-silueta__line" />
      <path d="M324 104 L344 98 L354 108" className="moto-silueta__line" />
      <path d="M332 118 L322 128 L338 134 Z" className="moto-silueta__line" />
      <path d="M338 128 L348 132" className="moto-silueta__fine" />
      <path d="M344 98 L350 84" className="moto-silueta__fine" />
      <ellipse cx={350} cy={82} rx={4} ry={2} className="moto-silueta__line" />

      <path d="M318 172 C 334 162, 372 162, 390 174" className="moto-silueta__line" />
      <path d="M74 166 C 88 148, 126 144, 152 158" className="moto-silueta__line" />
      <path d="M272 180 L122 185" className="moto-silueta__line" />
      <path d="M272 184 L122 189" className="moto-silueta__fine" />
      <circle cx={105} cy={185} r={15} className="moto-silueta__fine" />
      <path d="M214 184 L194 220" className="moto-silueta__fine" />
    </g>
  );
}

function SiluetaTouring() {
  return (
    <g>
      <Wheel cx={100} cy={185} r={38} spokes={20} disc />
      <Wheel cx={360} cy={185} r={38} spokes={20} disc />

      <path d="M350 58 C 374 62, 384 82, 380 108 L360 106 C 362 86, 358 70, 350 58 Z" className="moto-silueta__hatch-fill" />
      <path d="M350 58 C 374 62, 384 82, 380 108 L360 106 C 362 86, 358 70, 350 58 Z" className="moto-silueta__line" />
      <path d="M310 106 C 332 90, 358 92, 376 112 L370 152 C 348 160, 326 154, 314 144 Z" className="moto-silueta__hatch-fill" />
      <path d="M310 106 C 332 90, 358 92, 376 112 L370 152 C 348 160, 326 154, 314 144 Z" className="moto-silueta__line" />
      <path d="M320 112 C 338 102, 358 104, 368 116" className="moto-silueta__fine" />
      <circle cx={346} cy={128} r={9} className="moto-silueta__line" />
      <circle cx={346} cy={128} r={5} className="moto-silueta__fine" />
      <path d="M310 122 L300 128" className="moto-silueta__fine" />
      <path d="M376 124 L386 128" className="moto-silueta__fine" />

      <path d="M214 112 C 240 92, 300 90, 326 110 C 316 140, 260 148, 222 136 Z" className="moto-silueta__hatch-fill" />
      <path d="M214 112 C 240 92, 300 90, 326 110 C 316 140, 260 148, 222 136 Z" className="moto-silueta__line" />
      <path d="M224 112 C 246 100, 290 98, 312 110" className="moto-silueta__fine" />
      <ellipse cx={288} cy={98} rx={7} ry={3} className="moto-silueta__line" />

      <path d="M148 108 C 166 98, 198 98, 216 106 L218 118 L158 122 Z" className="moto-silueta__hatch-fill" />
      <path d="M148 108 C 166 98, 198 98, 216 106 L218 118 L158 122 Z" className="moto-silueta__line" />
      <path d="M218 102 C 240 94, 266 96, 280 108 L272 120 L220 116 Z" className="moto-silueta__hatch-fill" />
      <path d="M218 102 C 240 94, 266 96, 280 108 L272 120 L220 116 Z" className="moto-silueta__line" />
      <path d="M160 110 C 184 104, 208 104, 222 110" className="moto-silueta__fine" strokeDasharray="2 2" />

      <path d="M104 88 L148 94 L148 120 L108 116 Z" className="moto-silueta__hatch-fill" />
      <path d="M104 88 L148 94 L148 120 L108 116 Z" className="moto-silueta__line" />
      <path d="M114 94 L142 98" className="moto-silueta__fine" />
      <path d="M114 104 L142 108" className="moto-silueta__fine" />
      <path d="M130 132 L166 128 L170 158 L134 160 Z" className="moto-silueta__hatch-fill" />
      <path d="M130 132 L166 128 L170 158 L134 160 Z" className="moto-silueta__line" />
      <path d="M138 138 L160 136" className="moto-silueta__fine" />

      <path d="M208 148 L282 148 L290 184 L202 184 Z" className="moto-silueta__hatch-fill" />
      <path d="M208 148 L282 148 L290 184 L202 184 Z" className="moto-silueta__line" />
      <path d="M218 148 L220 118 L238 118 L240 148" className="moto-silueta__line" />
      <path d="M246 148 L248 112 L268 112 L270 148" className="moto-silueta__line" />
      <Aletas x1={216} x2={242} y={122} paso={2.8} />
      <Aletas x1={244} x2={272} y={118} paso={2.8} />
      <circle cx={234} cy={166} r={8} className="moto-silueta__fine" />
      <circle cx={260} cy={166} r={8} className="moto-silueta__fine" />

      <path d="M284 168 C 308 178, 330 176, 350 166" className="moto-silueta__line" />
      <path d="M286 174 C 310 182, 330 180, 348 172" className="moto-silueta__fine" />
      <path d="M348 162 L372 168 L368 178 L346 172 Z" className="moto-silueta__line" />

      <path d="M322 116 L344 146 L360 185" className="moto-silueta__line" />
      <path d="M322 116 L354 146 L368 185" className="moto-silueta__line" />
      <path d="M326 106 L346 100 L358 110" className="moto-silueta__line" />
      <path d="M350 100 L356 86" className="moto-silueta__fine" />
      <ellipse cx={356} cy={84} rx={4} ry={2} className="moto-silueta__line" />

      <path d="M318 174 C 334 164, 374 164, 392 176" className="moto-silueta__line" />
      <path d="M70 160 C 84 142, 124 138, 152 152" className="moto-silueta__line" />
      <path d="M158 118 L130 164" className="moto-silueta__line" />
      <path d={springPath(160, 120, 132, 162, 7, 2.5)} className="moto-silueta__fine" />
      <path d="M284 180 L116 185" className="moto-silueta__line" />
      <path d="M284 184 L116 189" className="moto-silueta__fine" />
      <circle cx={100} cy={185} r={15} className="moto-silueta__fine" />
      <path d="M206 184 L188 220" className="moto-silueta__fine" />
    </g>
  );
}

const SILUETAS = {
  'Baja cilindrada / Trabajo': SiluetaTrabajo,
  'Scooter / Automática': SiluetaScooter,
  'Enduro / Doble propósito': SiluetaEnduro,
  'Naked / Deportiva': SiluetaNaked,
  'Alta cilindrada / Touring': SiluetaTouring,
};

export default function MotoSiluetaSVG({
  tipoMoto,
  estadoSistemas,
  onSelectSistema,
  activeKey,
  modoPreview = false,
  className = '',
}) {
  const tipo = normalizarTipoMoto(tipoMoto);
  const Silueta = SILUETAS[tipo] || SiluetaTrabajo;
  const puntos = HOTSPOTS[tipo] || HOTSPOTS['Baja cilindrada / Trabajo'];

  return (
    <svg
      viewBox="0 0 480 260"
      preserveAspectRatio="xMidYMid meet"
      strokeWidth="1.5"
      className={`moto-silueta${modoPreview ? ' is-preview' : ''} ${className}`.trim()}
      role={modoPreview ? 'img' : 'group'}
      aria-label={modoPreview ? `Boceto técnico de ${tipo}` : `Radiografía de ${tipo} con puntos de estado`}
    >
      <defs>
        <pattern id="biela-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" stroke="currentColor" strokeWidth="0.6" strokeOpacity="0.16" />
        </pattern>
        <filter id="biela-pencil" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="bielaNoise" />
          <feDisplacementMap in="SourceGraphic" in2="bielaNoise" scale="0.35" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <marker
          id="biela-arrow"
          viewBox="0 0 6 6"
          refX="5"
          refY="3"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L6 3 L0 6 Z" fill="currentColor" />
        </marker>
      </defs>

      <g transform="translate(10 5)">
        <Cotas tipo={tipo} />

        <g className="moto-silueta__ghost" transform="translate(0.8 0.7)" aria-hidden="true">
          <Silueta />
        </g>
        <g className="moto-silueta__ink" filter="url(#biela-pencil)">
          <Silueta />
        </g>

        {!modoPreview && SISTEMAS.map((key) => {
          const punto = puntos[key];
          const item = estadoSistemas?.[key];
          const color = item?.status?.color || item?.color || COLOR_NEUTRO;
          const estado = item?.status?.label || item?.labelEstado || 'Sin registro';
          const etiqueta = item?.label || key;
          const activo = activeKey === key;

          return (
            <g
              key={key}
              className={`moto-silueta__hotspot${activo ? ' is-active' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`${etiqueta}: ${estado}`}
              onClick={() => onSelectSistema?.(key)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter' || evento.key === ' ') {
                  evento.preventDefault();
                  onSelectSistema?.(key);
                }
              }}
            >
              <title>{`${etiqueta} · ${estado}`}</title>
              <circle cx={punto.x} cy={punto.y} r={16} className="moto-silueta__reticle" stroke={color} />
              <circle cx={punto.x} cy={punto.y} r={10} fill={color} opacity={0.14} />
              <circle cx={punto.x} cy={punto.y} r={6} fill={color} stroke={color} strokeWidth={1.25} />
              <circle cx={punto.x} cy={punto.y} r={2.2} fill="#ffffff" opacity={0.95} />
              <path
                d={`M${punto.x - 21} ${punto.y} h5 M${punto.x + 16} ${punto.y} h5 M${punto.x} ${punto.y - 21} v5 M${punto.x} ${punto.y + 16} v5`}
                stroke={color}
                strokeWidth={1}
                className="moto-silueta__reticle-ticks"
              />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
