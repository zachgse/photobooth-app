"use client"
import { customToast, TOAST_IDS } from "@/components/toast";
import { db } from "@/lib/firebase";
import { addDoc, collection, doc, getDocs, onSnapshot, updateDoc, writeBatch } from "firebase/firestore";
import React, { createContext,useContext } from "react";

export type Role = "host" | "guest" | null;

export type PeerStatus = "waiting" | "connected" | "disconnected";

interface RTCInterface {
    remoteStream: MediaStream | null;
    remoteMuted: boolean;
    setLocalMuted: (muted:boolean) => void;
    peerStatus: PeerStatus;
    role: Role;
    setRole: (role: Role) => void;
    start: (roomId:string, role:"host"|"guest", localStream:MediaStream) => void;
    stop: () => void;
}

interface Negotiation {
    pc: RTCPeerConnection;
    channel: RTCDataChannel;
    sessionId: string;
    pending: RTCIceCandidateInit[];
    remoteReady: boolean;
    remoteStream: MediaStream | null;
    unsubs: (() => void)[];
}

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
    {
        urls: ["stun:stun.l.google.com:19302","stun:stun2.l.google.com:19302"]
    }
];

const fetchIceServers = async (): Promise<RTCIceServer[]> => {
    try {
        const response = await fetch("/api/turn", { cache: "no-store" });
        if (!response.ok) return FALLBACK_ICE_SERVERS;

        const data = await response.json();
        if (!Array.isArray(data?.iceServers) || data.iceServers.length === 0) return FALLBACK_ICE_SERVERS;

        return data.iceServers;
    } catch (error) {
        console.error("TURN FETCH ERROR", error);
        return FALLBACK_ICE_SERVERS;
    }
};

export const RTCContext = createContext<RTCInterface|null>(null);

export function RTCContextProvider({children}:{
    children: React.ReactNode
}) {
    const negotiationRef = React.useRef<Negotiation|null>(null);
    const roomUnsubRef = React.useRef<(() => void)|null>(null);
    const hasConnectedRef = React.useRef(false);
    const lastGuestJoinRef = React.useRef<string|null>(null);
    const lastSessionRef = React.useRef<string|null>(null);
    const negotiationCounterRef = React.useRef(0);
    const localMutedRef = React.useRef(false);
    const [remoteStream,setRemoteStream] = React.useState<MediaStream|null>(null);
    const [remoteMuted,setRemoteMuted] = React.useState(false);
    const [peerStatus,setPeerStatus] = React.useState<PeerStatus>("waiting");
    const [role,setRole] = React.useState<Role>(null);

    const closeNegotiation = React.useCallback(() => {
        const negotiation = negotiationRef.current;
        if (!negotiation) return;

        negotiationRef.current = null;
        negotiation.unsubs.forEach((unsub) => unsub());
        negotiation.pc.onicecandidate = null;
        negotiation.pc.ontrack = null;
        negotiation.pc.onconnectionstatechange = null;
        negotiation.channel.onopen = null;
        negotiation.channel.onmessage = null;
        negotiation.channel.close();
        negotiation.pc.close();
    }, []);

    const setLocalMuted = React.useCallback((muted:boolean) => {
        localMutedRef.current = muted;

        const channel = negotiationRef.current?.channel;
        if (channel?.readyState !== "open") return;

        try {
            channel.send(JSON.stringify({ muted }));
        } catch (error) {
            console.error("MUTE STATE SEND ERROR", error);
        }
    }, []);

    const stop = React.useCallback(() => {
        if (roomUnsubRef.current) {
            roomUnsubRef.current();
            roomUnsubRef.current = null;
        }

        closeNegotiation();
        negotiationCounterRef.current++;
        hasConnectedRef.current = false;
        lastGuestJoinRef.current = null;
        lastSessionRef.current = null;
        setPeerStatus("waiting");
        setRemoteStream(null);
        setRemoteMuted(false);
    }, [closeNegotiation]);

    const start = React.useCallback((roomId:string, role:"host"|"guest", localStream:MediaStream) => {
        stop();

        const startToken = negotiationCounterRef.current;
        let iceServers = FALLBACK_ICE_SERVERS;
        const roomRef = doc(db,"rooms",roomId);

        const beginNegotiation = () => {
            closeNegotiation();
            setRemoteMuted(false);

            if (hasConnectedRef.current) {
                setPeerStatus("disconnected");
                setRemoteStream(null);
            }
        };

        const deleteCandidates = async (collectionName:string, sessionId?:string) => {
            try {
                const snapshot = await getDocs(collection(roomRef,collectionName));
                const refs = snapshot.docs
                    .filter((candidateDoc) => !sessionId || candidateDoc.data().sessionId === sessionId)
                    .map((candidateDoc) => candidateDoc.ref);

                for (let i = 0; i < refs.length; i += 500) {
                    const batch = writeBatch(db);
                    refs.slice(i,i + 500).forEach((ref) => batch.delete(ref));
                    await batch.commit();
                }
            } catch (error) {
                console.error("ICE CANDIDATES DELETE ERROR", error);
            }
        };

        const addCandidate = (negotiation:Negotiation, candidate:RTCIceCandidateInit) => {
            negotiation.pc.addIceCandidate(candidate).catch((error) => {
                console.error("ADD ICE CANDIDATE ERROR", error);
            });
        };

        const applyRemoteDescription = async (negotiation:Negotiation, description:RTCSessionDescriptionInit) => {
            await negotiation.pc.setRemoteDescription(description);
            negotiation.remoteReady = true;
            negotiation.pending.splice(0).forEach((candidate) => addCandidate(negotiation,candidate));
        };

        const listenCandidates = (negotiation:Negotiation, remoteCollection:string) => {
            const unsubscribe = onSnapshot(
                collection(roomRef,remoteCollection),
                (snapshot) => {
                    snapshot.docChanges().forEach((change) => {
                        if (change.type !== "added") return;

                        const data = change.doc.data();
                        if (data.sessionId !== negotiation.sessionId) return;

                        const candidate: RTCIceCandidateInit = {
                            candidate: data.candidate,
                            sdpMid: data.sdpMid,
                            sdpMLineIndex: data.sdpMLineIndex,
                            usernameFragment: data.usernameFragment
                        };

                        if (negotiation.remoteReady) {
                            addCandidate(negotiation,candidate);
                        } else {
                            negotiation.pending.push(candidate);
                        }
                    });
                },
                (error) => {
                    console.error("ICE CANDIDATES SNAPSHOT ERROR", error);
                }
            );

            negotiation.unsubs.push(unsubscribe);
        };

        const createNegotiation = (sessionId:string, localCollection:string) => {
            const pc = new RTCPeerConnection({
                iceServers,
                iceCandidatePoolSize: 10
            });

            localStream.getTracks().forEach((track) => {
                pc.addTrack(track,localStream);
            });

            const channel = pc.createDataChannel("status", { negotiated: true, id: 0 });

            const negotiation: Negotiation = {
                pc,
                channel,
                sessionId,
                pending: [],
                remoteReady: false,
                remoteStream: null,
                unsubs: []
            };

            pc.onicecandidate = (event) => {
                if (!event.candidate) return;

                addDoc(collection(roomRef,localCollection), {
                    ...event.candidate.toJSON(),
                    sessionId
                }).catch((error) => {
                    console.error("ICE CANDIDATE WRITE ERROR", error);
                });
            };

            pc.ontrack = (event) => {
                const stream = event.streams[0] ?? new MediaStream([event.track]);
                negotiation.remoteStream = stream;
                setRemoteStream(stream);
            };

            channel.onopen = () => {
                if (negotiationRef.current !== negotiation) return;

                try {
                    channel.send(JSON.stringify({ muted: localMutedRef.current }));
                } catch (error) {
                    console.error("MUTE STATE SEND ERROR", error);
                }
            };

            channel.onmessage = (event) => {
                if (negotiationRef.current !== negotiation) return;

                try {
                    const data = JSON.parse(event.data);

                    if (typeof data?.muted === "boolean") {
                        setRemoteMuted(data.muted);
                    }
                } catch (error) {
                    console.error("MUTE STATE PARSE ERROR", error);
                }
            };

            pc.onconnectionstatechange = () => {
                if (negotiationRef.current !== negotiation) return;

                const state = pc.connectionState;

                if (state === "connected") {
                    hasConnectedRef.current = true;
                    setRemoteStream(negotiation.remoteStream);
                    setPeerStatus("connected");
                } else if (state === "disconnected" || state === "failed") {
                    deleteCandidates(localCollection,sessionId);

                    if (state === "failed") {
                        setRemoteMuted(false);
                    }

                    if (hasConnectedRef.current) {
                        setPeerStatus("disconnected");
                        setRemoteStream(null);
                    }

                    if (state === "failed" && role === "host" && lastGuestJoinRef.current) {
                        negotiateHost(lastGuestJoinRef.current).catch((error) => {
                            console.error("RENEGOTIATION ERROR", error);
                        });
                    }
                }
            };

            negotiationRef.current = negotiation;
            return negotiation;
        };

        const negotiateHost = async (guestJoin:string) => {
            const token = ++negotiationCounterRef.current;

            beginNegotiation();
            lastGuestJoinRef.current = guestJoin;

            await Promise.all([
                deleteCandidates("offerCandidates"),
                deleteCandidates("answerCandidates")
            ]);

            if (token !== negotiationCounterRef.current) return;

            const sessionId = crypto.randomUUID();
            const negotiation = createNegotiation(sessionId,"offerCandidates");
            let answered = false;

            listenCandidates(negotiation,"answerCandidates");

            negotiation.unsubs.push(onSnapshot(
                roomRef,
                (snapshot) => {
                    const answer = snapshot.data()?.answer;
                    if (answered || answer?.sessionId !== sessionId) return;

                    answered = true;
                    applyRemoteDescription(negotiation,{
                        type: answer.type,
                        sdp: answer.sdp
                    }).catch((error) => {
                        console.error("SET ANSWER ERROR", error);
                    });
                },
                (error) => {
                    console.error("ANSWER SNAPSHOT ERROR", error);
                }
            ));

            const offerDescription = await negotiation.pc.createOffer();
            await negotiation.pc.setLocalDescription(offerDescription);

            if (negotiationRef.current !== negotiation) return;

            await updateDoc(roomRef, {
                offer: {
                    sdp: offerDescription.sdp,
                    type: offerDescription.type,
                    sessionId,
                    guestJoin
                }
            });
        };

        const answerOffer = async (offer:{sdp:string, type:RTCSdpType, sessionId:string}) => {
            beginNegotiation();
            lastSessionRef.current = offer.sessionId;

            const negotiation = createNegotiation(offer.sessionId,"answerCandidates");

            listenCandidates(negotiation,"offerCandidates");

            await applyRemoteDescription(negotiation,{
                type: offer.type,
                sdp: offer.sdp
            });

            const answerDescription = await negotiation.pc.createAnswer();
            await negotiation.pc.setLocalDescription(answerDescription);

            if (negotiationRef.current !== negotiation) return;

            await updateDoc(roomRef, {
                answer: {
                    sdp: answerDescription.sdp,
                    type: answerDescription.type,
                    sessionId: offer.sessionId
                }
            });
        };

        fetchIceServers().then((servers) => {
            if (startToken !== negotiationCounterRef.current) return;

            if (servers === FALLBACK_ICE_SERVERS) {
                customToast.warning("Relay server unavailable. Connecting may fail on some networks.", {
                    toastId: TOAST_IDS.TURN,
                    autoClose: 5000,
                });
            }

            iceServers = servers;

            if (role === "host") {
                roomUnsubRef.current = onSnapshot(
                    roomRef,
                    (snapshot) => {
                        const guestJoin = snapshot.data()?.guestJoin;
                        if (!guestJoin || guestJoin === lastGuestJoinRef.current) return;

                        negotiateHost(guestJoin).catch((error) => {
                            console.error("HOST NEGOTIATION ERROR", error);
                        });
                    },
                    (error) => {
                        console.error("HOST SIGNALING SNAPSHOT ERROR", error);
                    }
                );
            } else {
                const guestJoin = crypto.randomUUID();

                roomUnsubRef.current = onSnapshot(
                    roomRef,
                    (snapshot) => {
                        const offer = snapshot.data()?.offer;
                        if (!offer || offer.guestJoin !== guestJoin || offer.sessionId === lastSessionRef.current) return;

                        answerOffer(offer).catch((error) => {
                            console.error("GUEST NEGOTIATION ERROR", error);
                        });
                    },
                    (error) => {
                        console.error("GUEST SIGNALING SNAPSHOT ERROR", error);
                    }
                );

                updateDoc(roomRef, { guestJoin }).catch((error) => {
                    console.error("GUEST JOIN WRITE ERROR", error);
                });
            }
        });
    }, [stop, closeNegotiation]);

    return (
        <RTCContext.Provider value={{remoteStream,remoteMuted,setLocalMuted,peerStatus,
                                    role,setRole,
                                    start,stop}}>
            {children}
        </RTCContext.Provider>
    )
}

export const useRTC = () => useContext(RTCContext);
