import {
    GLOBAL_PROFILE_ID,
    normalizeProcessName,
    type AppConfig,
    type GestureMapping,
    type SoftwareProfile,
} from './types';

export function getGesturePair(left: string, right: string): string {
    return `${left}|${right}`;
}

/**
 * Returns the software-specific profile for the foreground process. If the
 * foreground process has no profile, or its profile has no mappings yet, the
 * Global profile is used.
 */
export function resolveActiveProfile(config: AppConfig, foregroundProcess: string): SoftwareProfile {
    const normalized = normalizeProcessName(foregroundProcess);
    const globalProfile = config.profiles.find(profile => profile.id === GLOBAL_PROFILE_ID)
        ?? config.profiles[0];

    if (normalized) {
        const softwareProfile = config.profiles.find(
            profile => profile.id !== GLOBAL_PROFILE_ID
                && normalizeProcessName(profile.processName) === normalized,
        );
        if (softwareProfile && softwareProfile.mappings.length > 0) {
            return softwareProfile;
        }
    }
    return globalProfile;
}

export function findMappingForPair(
    profile: SoftwareProfile,
    gestureLeft: string,
    gestureRight: string,
): GestureMapping | undefined {
    const pair = getGesturePair(gestureLeft, gestureRight);
    return profile.mappings.find(mapping =>
        mapping.enabled && getGesturePair(mapping.gestureLeft, mapping.gestureRight) === pair,
    );
}
