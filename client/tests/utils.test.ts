import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAddressLine,
  formatCepMask,
  formatDatePtBr,
  formatDistance,
  formatDuration,
} from '../src/utils/format.ts';
import {
  buildGoogleMapsLegs,
  buildWazeUrl,
  buildWhatsAppRouteText,
} from '../src/utils/navigationLinks.ts';
import { buildAppPath, parseAppLocation } from '../src/utils/router.ts';

describe('Utilitários de Formatação (Frontend)', () => {
  it('formata distância, duração, data e máscara de CEP corretamente', () => {
    assert.equal(formatDistance(450), '450 m');
    assert.equal(formatDistance(2350), '2,4 km');
    assert.equal(formatDuration(1800), '30 min');
    assert.equal(formatDuration(5400), '1h 30min');
    assert.equal(formatDatePtBr('2026-12-26'), '26/12/2026');
    assert.equal(formatCepMask('01310100'), '01310-100');
    assert.equal(
      formatAddressLine({
        street: 'Av. Paulista',
        number: '1000',
        neighborhood: 'Bela Vista',
        city: 'São Paulo',
        state: 'SP',
      }),
      'Av. Paulista, 1000 - Bela Vista, São Paulo/SP'
    );
  });
});

describe('Links de Navegação e WhatsApp (Frontend)', () => {
  it('divide rotas com mais de 9 waypoints em múltiplas partes no Google Maps', () => {
    const depot = { lat: -23.55, lng: -46.63 };
    const stops = Array.from({ length: 12 }, (_, idx) => ({
      lat: -23.55 - idx * 0.005,
      lng: -46.63 - idx * 0.005,
    }));

    const legs = buildGoogleMapsLegs(depot, stops, true);
    assert.equal(legs.length, 2);
    assert.equal(legs[0].label, 'Google Maps — Parte 1');
    assert.equal(legs[1].label, 'Google Maps — Parte 2');
    assert.ok(legs[0].url.includes('travelmode=driving'));
  });

  it('gera texto do WhatsApp incluindo janela de horário e link do Waze', () => {
    const text = buildWhatsAppRouteText({
      routeName: 'Rota Manhã',
      scheduledDate: '2026-12-26',
      driverName: 'Carlos Silva',
      depotName: 'Depósito Central',
      depotLat: -23.55,
      depotLng: -46.63,
      totalDistanceM: 4200,
      totalDurationS: 900,
      returnToDepot: false,
      stops: [
        {
          stopOrder: 1,
          name: 'Café Paulista',
          addressLine: 'Av. Paulista, 1374, São Paulo/SP',
          deliveryWindow: '08:00 - 12:00',
          phone: '(11) 99999-0000',
          notes: 'Recepção',
          lat: -23.562,
          lng: -46.654,
        },
      ],
    });

    assert.ok(text.includes('*Rota Manhã*'));
    assert.ok(text.includes('Janela: 08:00 - 12:00'));
    assert.ok(text.includes(buildWazeUrl(-23.562, -46.654)));
  });
});

describe('Roteador por URL (Frontend)', () => {
  it('faz parse e serializa todas as rotas da aplicação incluindo Modo Motorista', () => {
    assert.deepEqual(parseAppLocation('/'), { tab: 'dashboard', routeId: null, driverMode: false });
    assert.deepEqual(parseAppLocation('/tracar'), { tab: 'planner', routeId: null, driverMode: false });
    assert.deepEqual(parseAppLocation('/rotas'), { tab: 'routes', routeId: null, driverMode: false });
    assert.deepEqual(parseAppLocation('/rotas/42'), { tab: 'routes', routeId: 42, driverMode: false });
    assert.deepEqual(parseAppLocation('/rotas/42/motorista'), {
      tab: 'routes',
      routeId: 42,
      driverMode: true,
    });
    assert.deepEqual(parseAppLocation('/enderecos'), {
      tab: 'addresses',
      routeId: null,
      driverMode: false,
    });
    assert.deepEqual(parseAppLocation('/motoristas'), {
      tab: 'drivers',
      routeId: null,
      driverMode: false,
    });

    assert.equal(buildAppPath({ tab: 'routes', routeId: 42, driverMode: false }), '/rotas/42');
    assert.equal(
      buildAppPath({ tab: 'routes', routeId: 42, driverMode: true }),
      '/rotas/42/motorista'
    );
    assert.equal(buildAppPath({ tab: 'planner', routeId: null, driverMode: false }), '/tracar');
  });
});
