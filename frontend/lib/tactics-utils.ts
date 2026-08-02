import type { HexStats, PlayerAttributes, TacticalSettings } from "@/types";
import type { Player } from "@/types";

function clamp(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function averagePlayerAttributes(roster: Player[]): PlayerAttributes {
  const defaultAttrs: PlayerAttributes = {
    pace: 50,
    shooting: 50,
    passing: 50,
    dribbling: 50,
    defending: 50,
    physical: 50,
  };

  const validPlayers = roster.filter(
    (player): player is Player =>
      !!player &&
      typeof player.attributes?.pace === "number" &&
      typeof player.attributes?.shooting === "number" &&
      typeof player.attributes?.passing === "number" &&
      typeof player.attributes?.dribbling === "number" &&
      typeof player.attributes?.defending === "number" &&
      typeof player.attributes?.physical === "number"
  );

  if (!validPlayers.length) {
    return defaultAttrs;
  }

  const totals = validPlayers.reduce(
    (acc, player) => {
      acc.pace += player.attributes.pace;
      acc.shooting += player.attributes.shooting;
      acc.passing += player.attributes.passing;
      acc.dribbling += player.attributes.dribbling;
      acc.defending += player.attributes.defending;
      acc.physical += player.attributes.physical;
      return acc;
    },
    { ...defaultAttrs }
  );

  const count = validPlayers.length;
  return {
    pace: clamp(totals.pace / count),
    shooting: clamp(totals.shooting / count),
    passing: clamp(totals.passing / count),
    dribbling: clamp(totals.dribbling / count),
    defending: clamp(totals.defending / count),
    physical: clamp(totals.physical / count),
  };
}

export function calculateHexStats(
  attributes: PlayerAttributes,
  settings: TacticalSettings
): HexStats {
  const atk = clamp(
    attributes.pace * 0.24 +
      attributes.shooting * 0.22 +
      attributes.dribbling * 0.24 +
      settings.buildUpSpeed * 0.22 +
      settings.tempo * 0.08
  );
  const bld = clamp(
    attributes.passing * 0.4 +
      attributes.dribbling * 0.2 +
      settings.buildUpSpeed * 0.3 +
      settings.tempo * 0.1
  );
  const def = clamp(
    attributes.defending * 0.35 +
      attributes.physical * 0.25 +
      settings.pressingIntensity * 0.25 +
      settings.defensiveLine * 0.15
  );
  const end = clamp(
    attributes.physical * 0.35 +
      attributes.shooting * 0.15 +
      settings.tempo * 0.25 +
      settings.pressingIntensity * 0.25
  );

  return {
    ATK: atk,
    BLD: bld,
    WID: settings.width,
    LEN: settings.defensiveLine,
    DEF: def,
    END: end,
  };
}
