---------------------------- MODULE MeettimeClient ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS
    MaxRequests,
    DatasetCodes,
    StaleCode

ASSUME StaleCode \notin DatasetCodes /\ "NONE" \notin DatasetCodes

VARIABLES
    load,
    requestId,
    responseEligibleRequestIds,
    datasetReqId,
    home,
    selectionCodes,
    savedCodes,
    linkCodes,
    storageBlocked,
    hasPendingStorageEvent,
    lastAddedCode

vars == <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
          selectionCodes, savedCodes, linkCodes, storageBlocked,
          hasPendingStorageEvent, lastAddedCode>>

AllCodes == DatasetCodes \cup {StaleCode}
ExternalSavedValues == {{}, DatasetCodes}
RequestIds == 1..MaxRequests

VisibleSelectedCodes ==
    IF load = "Ready" THEN selectionCodes \cap DatasetCodes ELSE {}

TypeOK ==
    /\ load \in {"Loading", "Failed", "Ready"}
    /\ requestId \in RequestIds
    /\ responseEligibleRequestIds \subseteq RequestIds
    /\ datasetReqId \in 0..MaxRequests
    /\ home \in {"storage", "link"}
    /\ selectionCodes \subseteq AllCodes
    /\ savedCodes \subseteq AllCodes
    /\ linkCodes \subseteq AllCodes
    /\ storageBlocked \in BOOLEAN
    /\ hasPendingStorageEvent \in BOOLEAN
    /\ lastAddedCode \in DatasetCodes \cup {"NONE"}

Init ==
    /\ load = "Loading"
    /\ requestId = 1
    /\ responseEligibleRequestIds = {1}
    /\ datasetReqId = 0
    /\ savedCodes = {StaleCode}
    /\ storageBlocked \in BOOLEAN
    /\ hasPendingStorageEvent = FALSE
    /\ lastAddedCode = "NONE"
    /\ \/ /\ home = "storage"
          /\ linkCodes = {}
          /\ selectionCodes = IF storageBlocked THEN {} ELSE savedCodes
       \/ /\ home = "link"
          /\ linkCodes = DatasetCodes
          /\ selectionCodes = linkCodes

LoadSucceeded(r) ==
    /\ r \in responseEligibleRequestIds
    /\ responseEligibleRequestIds' = responseEligibleRequestIds \ {r}
    /\ IF load = "Loading" /\ requestId = r
       THEN /\ load' = "Ready"
            /\ datasetReqId' = r
       ELSE UNCHANGED <<load, datasetReqId>>
    /\ lastAddedCode' = "NONE"
    /\ UNCHANGED <<requestId, home, selectionCodes, savedCodes, linkCodes,
                   storageBlocked, hasPendingStorageEvent>>

LoadFailed(r) ==
    /\ r \in responseEligibleRequestIds
    /\ IF load = "Loading" /\ requestId = r
       THEN /\ load' = "Failed"
            /\ UNCHANGED <<responseEligibleRequestIds, datasetReqId>>
       ELSE /\ responseEligibleRequestIds' = responseEligibleRequestIds \ {r}
            /\ UNCHANGED <<load, datasetReqId>>
    /\ lastAddedCode' = "NONE"
    /\ UNCHANGED <<requestId, home, selectionCodes, savedCodes, linkCodes,
                   storageBlocked, hasPendingStorageEvent>>

RetryLoad ==
    /\ load = "Failed"
    /\ requestId < MaxRequests
    /\ requestId' = requestId + 1
    /\ load' = "Loading"
    /\ responseEligibleRequestIds' = responseEligibleRequestIds \cup {requestId + 1}
    /\ lastAddedCode' = "NONE"
    /\ UNCHANGED <<datasetReqId, home, selectionCodes, savedCodes, linkCodes,
                   storageBlocked, hasPendingStorageEvent>>

ToggleSubject(c) ==
    /\ load = "Ready"
    /\ c \in DatasetCodes
    /\ LET adding == c \notin selectionCodes
           nextCodes == IF adding
                        THEN selectionCodes \cup {c}
                        ELSE selectionCodes \ {c}
       IN /\ selectionCodes' = nextCodes
          /\ lastAddedCode' = IF adding THEN c ELSE "NONE"
          /\ IF home = "storage"
             THEN /\ savedCodes' = IF storageBlocked THEN savedCodes ELSE nextCodes
                  /\ UNCHANGED linkCodes
             ELSE /\ linkCodes' = nextCodes
                  /\ UNCHANGED savedCodes
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
                   storageBlocked, hasPendingStorageEvent>>

ClearSubjects ==
    /\ load = "Ready"
    /\ selectionCodes # {}
    /\ selectionCodes' = {}
    /\ lastAddedCode' = "NONE"
    /\ IF home = "storage"
       THEN /\ savedCodes' = IF storageBlocked THEN savedCodes ELSE {}
            /\ UNCHANGED linkCodes
       ELSE /\ linkCodes' = {}
            /\ UNCHANGED savedCodes
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
                   storageBlocked, hasPendingStorageEvent>>

OtherTabStorageUpdate(newCodes) ==
    /\ ~storageBlocked
    /\ ~hasPendingStorageEvent
    /\ newCodes \in ExternalSavedValues
    /\ newCodes # savedCodes
    /\ savedCodes' = newCodes
    /\ hasPendingStorageEvent' = TRUE
    /\ lastAddedCode' = "NONE"
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
                   selectionCodes, linkCodes, storageBlocked>>

ReceiveStorageEvent ==
    /\ hasPendingStorageEvent
    /\ hasPendingStorageEvent' = FALSE
    /\ lastAddedCode' = "NONE"
    /\ IF home = "storage"
       THEN selectionCodes' = savedCodes
       ELSE UNCHANGED selectionCodes
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
                   savedCodes, linkCodes, storageBlocked>>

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
    \/ ClearSubjects
    \/ \E codes \in ExternalSavedValues : OtherTabStorageUpdate(codes)
    \/ ReceiveStorageEvent
    \/ RetriesExhaustedStutter

Spec == Init /\ [][Next]_vars

LinkUrlMatchesSelection ==
    (home = "link") => (linkCodes = selectionCodes)

ReadyDatasetConsistent ==
    (load = "Ready") <=> (datasetReqId \in RequestIds /\ datasetReqId = requestId)

StorageFailurePreservesInMemorySelection ==
    /\ storageBlocked => (savedCodes = {StaleCode})
    /\ (lastAddedCode # "NONE") => (lastAddedCode \in selectionCodes)

StorageSelectionConverges ==
    (home = "storage" /\ ~storageBlocked /\ ~hasPendingStorageEvent) => (selectionCodes = savedCodes)

IsExternalTabUpdate ==
    /\ ~hasPendingStorageEvent
    /\ hasPendingStorageEvent'
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
                   selectionCodes, linkCodes, storageBlocked>>

IsClientStorageEdit ==
    /\ home = "storage"
    /\ ~storageBlocked
    /\ load = "Ready"
    /\ selectionCodes' = savedCodes'
    /\ selectionCodes' # selectionCodes
    /\ UNCHANGED <<load, requestId, responseEligibleRequestIds, datasetReqId, home,
                   linkCodes, storageBlocked, hasPendingStorageEvent>>

SavedSelectionOnlyChangesOnUserEdit ==
    [][(savedCodes' # savedCodes) => (IsExternalTabUpdate \/ IsClientStorageEdit)]_vars

ShareLinkNeverMutatesStorage ==
    [][(home = "link" /\ savedCodes' # savedCodes) => IsExternalTabUpdate]_vars

LateOrFailedResponseNeverClobbersReady ==
    [][(load = "Ready") => (load' = "Ready" /\ datasetReqId' = datasetReqId)]_vars

OtherTabSyncRespectsHome ==
    [][
        (hasPendingStorageEvent /\ ~hasPendingStorageEvent') =>
            IF home = "storage"
            THEN selectionCodes' = savedCodes
            ELSE selectionCodes' = selectionCodes
    ]_vars

=============================================================================
