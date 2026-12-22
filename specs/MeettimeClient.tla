---------------------------- MODULE MeettimeClient ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS
    MaxRequests,
    DatasetCodes,
    StaleCode,
    DatasetLevels

ASSUME StaleCode \notin DatasetCodes

VARIABLES
    load,
    requestId,
    responseEligibleRequestIds,
    datasetReqId,
    selectionCodes,
    savedCodes,
    selectionLevels,
    savedLevels,
    storageBlocked,
    hasPendingStorageEvent

vars == <<load, requestId, responseEligibleRequestIds, datasetReqId,
          selectionCodes, savedCodes, selectionLevels, savedLevels,
          storageBlocked, hasPendingStorageEvent>>

AllCodes == DatasetCodes \cup {StaleCode}
ExternalSavedCodes == {{}, DatasetCodes}
ExternalSavedLevels == SUBSET DatasetLevels
RequestIds == 1..MaxRequests

VisibleSelectedCodes ==
    IF load = "Ready" THEN selectionCodes \cap DatasetCodes ELSE {}

TypeOK ==
    /\ load \in {"Loading", "Failed", "Ready"}
    /\ requestId \in RequestIds
    /\ responseEligibleRequestIds \subseteq RequestIds
    /\ datasetReqId \in 0..MaxRequests
    /\ selectionCodes \subseteq AllCodes
    /\ savedCodes \subseteq AllCodes
    /\ selectionLevels \subseteq DatasetLevels
    /\ savedLevels \subseteq DatasetLevels
    /\ storageBlocked \in BOOLEAN
    /\ hasPendingStorageEvent \in BOOLEAN

Init ==
    /\ load = "Loading"
    /\ requestId = 1
    /\ responseEligibleRequestIds = {1}
    /\ datasetReqId = 0
    /\ savedCodes = {StaleCode}
    /\ savedLevels = DatasetLevels
    /\ storageBlocked \in BOOLEAN
    /\ hasPendingStorageEvent = FALSE
    /\ selectionCodes = IF storageBlocked THEN {} ELSE savedCodes
    /\ selectionLevels = IF storageBlocked THEN {} ELSE savedLevels

LoadSucceeded(r) ==
    /\ r \in responseEligibleRequestIds
    /\ responseEligibleRequestIds' = responseEligibleRequestIds \ {r}
    /\ IF load = "Loading" /\ requestId = r
       THEN /\ load' = "Ready"
            /\ datasetReqId' = r
       ELSE UNCHANGED <<load, datasetReqId>>
    /\ UNCHANGED <<requestId, selectionCodes, savedCodes, selectionLevels, savedLevels,
                   storageBlocked, hasPendingStorageEvent>>

LoadFailed(r) ==
    /\ r \in responseEligibleRequestIds
    /\ IF load = "Loading" /\ requestId = r
       THEN /\ load' = "Failed"
            /\ UNCHANGED <<responseEligibleRequestIds, datasetReqId>>
       ELSE /\ responseEligibleRequestIds' = responseEligibleRequestIds \ {r}
            /\ UNCHANGED <<load, datasetReqId>>
    /\ UNCHANGED <<requestId, selectionCodes, savedCodes, selectionLevels, savedLevels,
                   storageBlocked, hasPendingStorageEvent>>

RetryLoad ==
    /\ load = "Failed"
    /\ requestId < MaxRequests
    /\ requestId' = requestId + 1
    /\ load' = "Loading"
    /\ responseEligibleRequestIds' = responseEligibleRequestIds \cup {requestId + 1}
    /\ UNCHANGED <<datasetReqId, selectionCodes, savedCodes, selectionLevels, savedLevels,
                   storageBlocked, hasPendingStorageEvent>>

ToggleSubject(c) ==
    /\ load = "Ready"
    /\ c \in DatasetCodes
    /\ LET nextCodes == IF c \in selectionCodes
                        THEN selectionCodes \ {c}
                        ELSE selectionCodes \cup {c}
       IN /\ selectionCodes' = nextCodes
          /\ savedCodes' = IF storageBlocked THEN savedCodes ELSE nextCodes
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionLevels, savedLevels, storageBlocked, hasPendingStorageEvent>>

ToggleLevel(l) ==
    /\ load = "Ready"
    /\ l \in DatasetLevels
    /\ LET nextLevels == IF l \in selectionLevels
                         THEN selectionLevels \ {l}
                         ELSE selectionLevels \cup {l}
       IN /\ selectionLevels' = nextLevels
          /\ savedLevels' = IF storageBlocked THEN savedLevels ELSE nextLevels
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionCodes, savedCodes, storageBlocked, hasPendingStorageEvent>>

ClearLevels ==
    /\ load = "Ready"
    /\ selectionLevels # {}
    /\ selectionLevels' = {}
    /\ savedLevels' = IF storageBlocked THEN savedLevels ELSE {}
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionCodes, savedCodes, storageBlocked, hasPendingStorageEvent>>

ClearSubjects ==
    /\ load = "Ready"
    /\ selectionCodes # {}
    /\ selectionCodes' = {}
    /\ selectionLevels' = {}
    /\ savedCodes' = IF storageBlocked THEN savedCodes ELSE {}
    /\ savedLevels' = IF storageBlocked THEN savedLevels ELSE {}
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   storageBlocked, hasPendingStorageEvent>>

OtherTabStorageUpdate(newCodes, newLevels) ==
    /\ ~storageBlocked
    /\ ~hasPendingStorageEvent
    /\ \/ /\ newCodes \in ExternalSavedCodes
          /\ newCodes # savedCodes
          /\ newLevels = savedLevels
       \/ /\ newLevels \in ExternalSavedLevels
          /\ newLevels # savedLevels
          /\ newCodes = savedCodes
       \/ /\ newCodes = {}
          /\ newLevels = {}
          /\ (savedCodes # {} \/ savedLevels # {})
    /\ savedCodes' = newCodes
    /\ savedLevels' = newLevels
    /\ hasPendingStorageEvent' = TRUE
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionCodes, selectionLevels, storageBlocked>>

ReceiveStorageEvent ==
    /\ hasPendingStorageEvent
    /\ hasPendingStorageEvent' = FALSE
    /\ selectionCodes' = savedCodes
    /\ selectionLevels' = savedLevels
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   savedCodes, savedLevels, storageBlocked>>

RetriesExhaustedStutter ==
    /\ load = "Failed"
    /\ requestId = MaxRequests
    /\ responseEligibleRequestIds = {}
    /\ ~hasPendingStorageEvent
    /\ UNCHANGED vars

Next ==
    \/ \E r \in RequestIds : LoadSucceeded(r)
    \/ \E r \in RequestIds : LoadFailed(r)
    \/ RetryLoad
    \/ \E c \in DatasetCodes : ToggleSubject(c)
    \/ \E l \in DatasetLevels : ToggleLevel(l)
    \/ ClearLevels
    \/ ClearSubjects
    \/ \E codes \in ExternalSavedCodes \cup {savedCodes},
          levels \in ExternalSavedLevels :
          OtherTabStorageUpdate(codes, levels)
    \/ ReceiveStorageEvent
    \/ RetriesExhaustedStutter

Spec == Init /\ [][Next]_vars

ReadyDatasetConsistent ==
    (load = "Ready") <=> (datasetReqId \in RequestIds /\ datasetReqId = requestId)

StorageSelectionConverges ==
    (~storageBlocked /\ ~hasPendingStorageEvent) =>
        (selectionCodes = savedCodes /\ selectionLevels = savedLevels)

IsExternalTabUpdate ==
    /\ ~hasPendingStorageEvent
    /\ hasPendingStorageEvent'
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionCodes, selectionLevels, storageBlocked>>

IsClientSubjectEdit ==
    /\ ~storageBlocked
    /\ load = "Ready"
    /\ selectionCodes' = savedCodes'
    /\ selectionCodes' # selectionCodes
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionLevels, savedLevels, storageBlocked, hasPendingStorageEvent>>

IsClientLevelEdit ==
    /\ ~storageBlocked
    /\ load = "Ready"
    /\ selectionLevels' = savedLevels'
    /\ selectionLevels' # selectionLevels
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   selectionCodes, savedCodes, storageBlocked, hasPendingStorageEvent>>

IsClientClearAll ==
    /\ ~storageBlocked
    /\ load = "Ready"
    /\ selectionCodes # {}
    /\ selectionCodes' = {}
    /\ savedCodes' = {}
    /\ selectionLevels' = {}
    /\ savedLevels' = {}
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId,
                   storageBlocked, hasPendingStorageEvent>>

SavedCodesOnlyChangesOnSubjectOrClear ==
    [][(savedCodes' # savedCodes) =>
        (IsExternalTabUpdate \/ IsClientSubjectEdit \/ IsClientClearAll)]_vars

SavedLevelsOnlyChangesOnLevelOrClear ==
    [][(savedLevels' # savedLevels) =>
        (IsExternalTabUpdate \/ IsClientLevelEdit \/ IsClientClearAll)]_vars

LateOrFailedResponseNeverClobbersReady ==
    [][(load = "Ready") => (load' = "Ready" /\ datasetReqId' = datasetReqId)]_vars

StorageFailurePreservesInMemorySelection ==
    [][storageBlocked =>
        /\ UNCHANGED <<savedCodes, savedLevels>>
        /\ IF load = "Ready"
           THEN \/ UNCHANGED <<selectionCodes, selectionLevels>>
                \/ (\E c \in DatasetCodes :
                       /\ selectionCodes' = IF c \in selectionCodes
                                            THEN selectionCodes \ {c}
                                            ELSE selectionCodes \cup {c}
                       /\ UNCHANGED selectionLevels)
                \/ (\E l \in DatasetLevels :
                       /\ selectionLevels' = IF l \in selectionLevels
                                             THEN selectionLevels \ {l}
                                             ELSE selectionLevels \cup {l}
                       /\ UNCHANGED selectionCodes)
                \/ (selectionLevels # {} /\ selectionLevels' = {} /\ UNCHANGED selectionCodes)
                \/ (selectionCodes # {} /\ selectionCodes' = {} /\ selectionLevels' = {})
           ELSE UNCHANGED <<selectionCodes, selectionLevels>>
    ]_vars

=============================================================================
