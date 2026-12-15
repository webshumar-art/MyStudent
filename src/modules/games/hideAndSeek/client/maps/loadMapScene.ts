import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import { getHideSeekMap } from '../../../../../games/hideAndSeek/maps.ts';
import type { HideSeekMapId } from '../../../../../games/hideAndSeek/protocol.ts';

/**
 * Dynamically imports ONLY the requested map builder chunk on demand so all 7 maps
 * are never loaded into memory or the main bundle at the same time.
 */
export async function loadMapScene(mapId: HideSeekMapId, quality: HideSeekQuality): Promise<THREE.Group> {
  const map = getHideSeekMap(mapId);
  switch (map.id) {
    case 'ciudad': {
      const mod = await import('./buildCiudad.ts');
      return mod.buildCiudadMap(map, quality);
    }
    case 'instituto': {
      const mod = await import('./buildInstituto.ts');
      return mod.buildInstitutoMap(map, quality);
    }
    case 'supermercado': {
      const mod = await import('./buildSupermercado.ts');
      return mod.buildSupermercadoMap(map, quality);
    }
    case 'parque': {
      const mod = await import('./buildParque.ts');
      return mod.buildParqueMap(map, quality);
    }
    case 'centro_comercial': {
      const mod = await import('./buildCentroComercial.ts');
      return mod.buildCentroComercialMap(map, quality);
    }
    case 'viviendas': {
      const mod = await import('./buildViviendas.ts');
      return mod.buildViviendasMap(map, quality);
    }
    case 'deportivo': {
      const mod = await import('./buildDeportivo.ts');
      return mod.buildDeportivoMap(map, quality);
    }
  }
}
