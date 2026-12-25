export class AssetStore {
  private images = new Map<string, HTMLImageElement>();
  private loading = new Map<string, Promise<HTMLImageElement>>();

  public loadImage(key: string, src: string): Promise<HTMLImageElement> {
    const existing = this.images.get(key);
    if (existing) {
      return Promise.resolve(existing);
    }
    const inflight = this.loading.get(key);
    if (inflight) {
      return inflight;
    }
    const promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.images.set(key, img);
        this.loading.delete(key);
        resolve(img);
      };
      img.onerror = () => {
        this.loading.delete(key);
        reject(new Error(`Failed to load image: ${src}`));
      };
      img.src = src;
    });
    this.loading.set(key, promise);
    return promise;
  }

  public get(key: string): HTMLImageElement | undefined {
    return this.images.get(key);
  }

  public async loadCoreBundle(): Promise<void> {
    const manifest: Array<[string, string]> = [
      // Player & Dropship
      ['unit_player', './assets/sprites/units/scifiUnit_03.png'],
      ['unit_player_alt', './assets/sprites/units/scifiUnit_04.png'],
      ['unit_dropship', './assets/sprites/units/scifiUnit_07.png'],
      ['unit_carrier', './assets/sprites/units/scifiUnit_06.png'],

      // Beast chassis & flanks & escort drones
      ['unit_crawler_red', './assets/sprites/units/scifiUnit_22.png'],
      ['unit_tank_red', './assets/sprites/units/scifiUnit_21.png'],
      ['unit_claw_red', './assets/sprites/units/scifiUnit_23.png'],
      ['unit_crawler_green', './assets/sprites/units/scifiUnit_34.png'],
      ['unit_tank_green', './assets/sprites/units/scifiUnit_33.png'],
      ['unit_claw_green', './assets/sprites/units/scifiUnit_35.png'],
      ['unit_crawler_steel', './assets/sprites/units/scifiUnit_46.png'],
      ['unit_tank_steel', './assets/sprites/units/scifiUnit_45.png'],
      ['unit_claw_steel', './assets/sprites/units/scifiUnit_47.png'],
      ['unit_drone_red', './assets/sprites/units/scifiUnit_19.png'],
      ['unit_drone_green', './assets/sprites/units/scifiUnit_33.png'],
      ['unit_drone_steel', './assets/sprites/units/scifiUnit_45.png'],

      // Structures & Armor modules & Extraction Pad
      ['struct_01', './assets/sprites/struct/scifiStructure_01.png'],
      ['struct_02', './assets/sprites/struct/scifiStructure_02.png'],
      ['struct_03', './assets/sprites/struct/scifiStructure_03.png'],
      ['struct_04', './assets/sprites/struct/scifiStructure_04.png'],
      ['struct_05', './assets/sprites/struct/scifiStructure_05.png'],
      ['struct_06', './assets/sprites/struct/scifiStructure_06.png'],
      ['struct_07', './assets/sprites/struct/scifiStructure_07.png'],
      ['struct_08', './assets/sprites/struct/scifiStructure_08.png'],
      ['struct_11', './assets/sprites/struct/scifiStructure_11.png'],
      ['struct_12', './assets/sprites/struct/scifiStructure_12.png'],
      ['struct_13', './assets/sprites/struct/scifiStructure_13.png'],
      ['struct_14', './assets/sprites/struct/scifiStructure_14.png'],
      ['struct_15', './assets/sprites/struct/scifiStructure_15.png'],
      ['struct_16', './assets/sprites/struct/scifiStructure_16.png'],

      // Environment & Salvage Parts
      ['env_01', './assets/sprites/env/scifiEnvironment_01.png'],
      ['env_02', './assets/sprites/env/scifiEnvironment_02.png'],
      ['env_03', './assets/sprites/env/scifiEnvironment_03.png'],
      ['env_04', './assets/sprites/env/scifiEnvironment_04.png'],
      ['env_05', './assets/sprites/env/scifiEnvironment_05.png'],
      ['env_06', './assets/sprites/env/scifiEnvironment_06.png'],
      ['env_07', './assets/sprites/env/scifiEnvironment_07.png'],
      ['env_08', './assets/sprites/env/scifiEnvironment_08.png'],
      ['env_09', './assets/sprites/env/scifiEnvironment_09.png'],
      ['env_10', './assets/sprites/env/scifiEnvironment_10.png'],
      ['env_11', './assets/sprites/env/scifiEnvironment_11.png'],
      ['env_12', './assets/sprites/env/scifiEnvironment_12.png'],
      ['env_14', './assets/sprites/env/scifiEnvironment_14.png'],
      ['env_16', './assets/sprites/env/scifiEnvironment_16.png'],
      ['env_17', './assets/sprites/env/scifiEnvironment_17.png'],
      ['env_18', './assets/sprites/env/scifiEnvironment_18.png'],
      ['env_19', './assets/sprites/env/scifiEnvironment_19.png'],
      ['env_20', './assets/sprites/env/scifiEnvironment_20.png'],

      // Tiles (Core Stage 1 Rustbone + Path)
      ['tile_01', './assets/sprites/tiles/scifiTile_01.png'],
      ['tile_02', './assets/sprites/tiles/scifiTile_02.png'],
      ['tile_03', './assets/sprites/tiles/scifiTile_03.png'],
      ['tile_04', './assets/sprites/tiles/scifiTile_04.png'],
      ['tile_05', './assets/sprites/tiles/scifiTile_05.png'],
      ['tile_17', './assets/sprites/tiles/scifiTile_17.png'],
      ['tile_27', './assets/sprites/tiles/scifiTile_27.png'],
      ['tile_28', './assets/sprites/tiles/scifiTile_28.png'],
      ['tile_41', './assets/sprites/tiles/scifiTile_41.png'],
      ['tile_42', './assets/sprites/tiles/scifiTile_42.png'],

      // Reticle & UI Canvas Icons
      ['icon_target', './assets/icons/target.png'],
      ['icon_exit', './assets/icons/exitRight.png'],
      ['icon_warning', './assets/icons/warning.png'],
      ['icon_gear', './assets/icons/gear.png'],
    ];

    await Promise.all(manifest.map(([key, src]) => this.loadImage(key, src)));
  }

  public async loadBiomeBundle(biome: 'rustbone' | 'crystal' | 'scrapyard' | 'frostsalt'): Promise<void> {
    if (biome === 'rustbone') return;
    const extra: Array<[string, string]> = [];
    if (biome === 'frostsalt') {
      extra.push(
        ['tile_13', './assets/sprites/tiles/scifiTile_13.png'],
        ['tile_14', './assets/sprites/tiles/scifiTile_14.png'],
        ['tile_08', './assets/sprites/tiles/scifiTile_08.png'],
        ['tile_09', './assets/sprites/tiles/scifiTile_09.png'],
        ['tile_10', './assets/sprites/tiles/scifiTile_10.png']
      );
    } else if (biome === 'crystal' || biome === 'scrapyard') {
      extra.push(
        ['tile_06', './assets/sprites/tiles/scifiTile_06.png'],
        ['tile_07', './assets/sprites/tiles/scifiTile_07.png'],
        ['tile_18', './assets/sprites/tiles/scifiTile_18.png'],
        ['tile_19', './assets/sprites/tiles/scifiTile_19.png'],
        ['tile_31', './assets/sprites/tiles/scifiTile_31.png'],
        ['tile_32', './assets/sprites/tiles/scifiTile_32.png']
      );
    }
    await Promise.all(extra.map(([key, src]) => this.loadImage(key, src)));
  }
}
