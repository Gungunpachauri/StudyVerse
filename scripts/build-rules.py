"""Builds database.rules.json. The Realtime Database rules language has no functions, so shared checks are
written once here and pasted into every rule that needs them. Edit this file, then run:
    python scripts/build-rules.py
See docs/town-data.md for what the rules allow; `npm run test:rules` checks them with pretend players."""
import json, pathlib

T = "root.child('towns').child($town)"                      # the town, as it is now
SIGNED = "auth != null"
TM = f"{SIGNED} && {T}.child('members').child(auth.uid).exists()"     # I am a member of this town
OWNER = f"{SIGNED} && {T}.child('info/owner').val() === auth.uid"     # I own this town
def hm(hh):  # I live in household `hh` (both sides agree, so a stale entry gives no access)
    return (f"{TM} && {T}.child('households').child({hh}).child('members').child(auth.uid).exists()"
            f" && {T}.child('members').child(auth.uid).child('household').val() === {hh}")
def visiting(hh):  # I was let into household `hh` and the visit has not run out
    return f"{TM} && {T}.child('households').child({hh}).child('visitors').child(auth.uid).child('until').val() > now"
HM = hm("$hh")
def name(path="newData"):
    return f"{path}.isString() && {path}.val().length >= 1 && {path}.val().length <= 40"
CODE = "newData.isString() && newData.val().length >= 8 && newData.val().length <= 40"
def text(n):
    return f"newData.isString() && newData.val().length >= 1 && newData.val().length <= {n}"
MINUTES = "newData.isNumber() && newData.val() >= 0 && newData.val() <= 20000"
NOTHING_ELSE = {"$other": {".validate": False}}
MOD = f"({OWNER}) || ({TM} && {T}.child('mods').child(auth.uid).val() === true)"   # owner or a town moderator
HAS_ACCOUNT = "root.child('accounts').child(auth.uid).exists()"
def blocked_by(uid):  # `uid` has blocked me
    return f"root.child('blocks').child({uid}).child(auth.uid).exists()"
def friends_with(uid):
    return f"root.child('friends').child(auth.uid).child({uid}).exists()"
def at_now():
    return "newData.isNumber() && newData.val() <= now + 60000"

# Legacy two-player paths, used by the live game until it switches to towns (see docs/town-data.md).
SEAT = f"{SIGNED} && (root.child('members/one').val() === auth.uid || root.child('members/two').val() === auth.uid)"
legacy = {
    "members": {
        ".read": SIGNED,
        "one": {".write": "auth != null && !data.exists() && newData.val() === auth.uid"},
        "two": {".write": "auth != null && !data.exists() && newData.val() === auth.uid && root.child('members/one').val() !== auth.uid && root.child('invite/code').exists() && newData.parent().parent().child('joinCodes').child(auth.uid).val() === root.child('invite/code').val()"},
    },
    "joinCodes": {"$uid": {".write": "$uid === auth.uid && !data.exists()"}},
    "invite": {".read": SEAT, ".write": "auth != null && root.child('members/one').val() === auth.uid"},
    "players": {".read": SEAT, "$uid": {".write": f"$uid === auth.uid && {SEAT}"}},
    "island": {".read": SEAT, ".write": SEAT},
}

PLACE_HH = "$place.replace('house-', '')"
place_ok = f"{TM} && (!$place.beginsWith('house-') || ({hm(PLACE_HH)}) || ({visiting(PLACE_HH)}))"

town = {
    "info": {
        ".read": TM,
        # Only town makers (listed by hand in the Firebase console under /makers) can start a town.
        ".write": "auth != null && !data.exists() && newData.child('owner').val() === auth.uid && root.child('makers').child(auth.uid).val() === true",
        ".validate": "newData.hasChildren(['name', 'owner', 'createdAt'])",
        "name": {".validate": name()},
        "owner": {".validate": "newData.isString()"},
        "createdAt": {".validate": "newData.isNumber()"},
        # Open towns: anyone signed in may join (houses stay invite-only).
        "open": {".write": OWNER, ".validate": "newData.isBoolean()"},
        **NOTHING_ELSE,
    },
    "invite": {
        ".read": TM,
        # The owner; when the town is created, the creator (info arrives in the same write).
        ".write": "auth != null && newData.parent().child('info/owner').val() === auth.uid && newData.exists()",
        ".validate": "newData.hasChildren(['code'])",
        "code": {".validate": CODE},
        **NOTHING_ELSE,
    },
    "joinCodes": {"$uid": {".write": "$uid === auth.uid", ".validate": CODE}},
    "members": {
        ".read": TM,
        "$uid": {
            ".write": (
                f"($uid === auth.uid && (data.exists() || ("
                f"newData.exists() && !{T}.child('banned').child($uid).exists() && ("
                f"newData.parent().parent().child('info/owner').val() === auth.uid || "
                f"{T}.child('info/open').val() === true || "
                f"({T}.child('invite/code').exists() && newData.parent().parent().child('joinCodes').child($uid).val() === {T}.child('invite/code').val())"
                f")))) || ({OWNER} && !newData.exists())"
            ),
            ".validate": "newData.hasChildren(['name', 'joinedAt'])",
            "name": {".validate": name()},
            "joinedAt": {".validate": "newData.isNumber() && (!data.exists() || newData.val() === data.val())"},
            # You can only point at a household you are a member of (checked in the same write).
            "household": {".validate": "newData.isString() && newData.parent().parent().parent().child('households').child(newData.val()).child('members').child($uid).exists()"},
            **NOTHING_ELSE,
        },
    },
    "banned": {".read": TM, "$uid": {".write": MOD, ".validate": "newData.val() === true"}},
    # Moderators help the owner: they can take down chat, notices and silence someone for a while.
    "mods": {".read": TM, "$uid": {".write": OWNER, ".validate": "newData.val() === true"}},
    "silenced": {".read": TM, "$uid": {".write": MOD, ".validate": "newData.isNumber() && newData.val() <= now + 604800000"}},
    "plots": {
        ".read": TM,
        "$plot": {
            ".write": (
                f"({TM} && !data.exists() && newData.isString()"
                f" && newData.parent().parent().child('households').child(newData.val()).child('members').child(auth.uid).exists()"
                f" && newData.parent().parent().child('members').child(auth.uid).child('household').val() === newData.val()"
                f" && newData.parent().parent().child('households').child(newData.val()).child('info/plot').val() === $plot)"
                f" || ({OWNER} && !newData.exists())"
            ),
            ".validate": "$plot.matches(/^[1-9][0-9]?$/) && newData.isString()",
        },
    },
    "households": {
        "$hh": {
            "info": {
                ".read": TM,
                ".write": f"{TM} && !data.exists() && newData.child('founder').val() === auth.uid",
                ".validate": "newData.hasChildren(['name', 'founder', 'createdAt'])",
                "name": {".validate": name()},
                "founder": {".validate": "newData.isString()"},
                "createdAt": {".validate": "newData.isNumber()"},
                # Claimed once, together with plots/<plot> in the same write.
                "plot": {
                    ".write": f"({HM}) && !data.exists()",
                    ".validate": "newData.isString() && newData.parent().parent().parent().parent().child('plots').child(newData.val()).val() === $hh",
                },
                **NOTHING_ELSE,
            },
            "members": {
                ".read": TM,
                "$uid": {
                    ".write": (
                        f"($uid === auth.uid && {TM} && ("
                        f"!newData.exists() || (!data.exists() && ("
                        # founding: the household info is created in the same write, by me
                        f"(!data.parent().parent().child('info').exists() && newData.parent().parent().child('info/founder').val() === auth.uid) || "
                        # joining: with the household's current code, or invited by a resident who is my friend
                        f"(({T}.child('households').child($hh).child('invite/code').exists() && newData.parent().parent().child('joinCodes').child($uid).val() === {T}.child('households').child($hh).child('invite/code').val())"
                        f" || {T}.child('households').child($hh).child('invited').child($uid).exists())"
                        f")))) || ({OWNER} && !newData.exists())"
                    ),
                    # The value is my room ("1".."4"), claimed in rooms/<n> in the same write: so at most four live here.
                    # Joining a household also points my town membership at it, in the same write.
                    ".validate": "newData.isString() && newData.val().matches(/^[1-4]$/) && newData.parent().parent().child('rooms').child(newData.val()).val() === $uid && newData.parent().parent().parent().parent().child('members').child($uid).child('household').val() === $hh",
                },
            },
            # Four rooms, one per resident: rooms/<n> = uid. Claimed when moving in, freed when leaving.
            "rooms": {
                ".read": TM,
                "$n": {
                    ".write": (
                        f"({TM} && !data.exists() && newData.val() === auth.uid && newData.parent().parent().child('members').child(auth.uid).val() === $n)"
                        f" || (!newData.exists() && (data.val() === auth.uid || {OWNER}))"
                    ),
                    ".validate": "$n.matches(/^[1-4]$/) && newData.isString()",
                },
            },
            # A resident invites a friend to move in; the friend accepts by moving in (and clears the invite).
            "invited": {
                ".read": HM,
                "$uid": {
                    ".read": "$uid === auth.uid",
                    ".write": f"(({HM}) && newData.exists() && newData.child('by').val() === auth.uid && {friends_with('$uid')} && !{blocked_by('$uid')}) || (!newData.exists() && (($uid === auth.uid) || ({HM})))",
                    ".validate": "newData.hasChildren(['by', 'name', 'at'])",
                    "by": {".validate": "newData.isString()"},
                    "name": {".validate": name()},
                    "at": {".validate": at_now()},
                    **NOTHING_ELSE,
                },
            },
            # The house design residents picked, and how far it is upgraded (two storeys at most).
            "design": {
                ".read": TM,
                ".write": HM,
                ".validate": "newData.hasChildren(['style', 'floors'])",
                "style": {".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 40"},
                "floors": {".validate": "newData.isNumber() && (newData.val() === 1 || newData.val() === 2)"},
                "roof": {".validate": "newData.isBoolean()"},
                **NOTHING_ELSE,
            },
            # Decorations by area: shared rooms and the rooftop (any resident), or a resident's own room (only them).
            "decor": {
                ".read": f"({HM}) || ({visiting('$hh')})",
                "$area": {
                    ".write": f"({HM}) && ($area === 'shared' || $area === 'roof' || {T}.child('households').child($hh).child('rooms').child($area.replace('room', '')).val() === auth.uid)",
                    ".validate": "$area.matches(/^(shared|roof|room[1-4])$/)",
                    "$item": {
                        ".validate": "newData.hasChildren(['id', 'item', 'x', 'y', 'placed']) && newData.child('id').val() === $item",
                        "id": {".validate": "newData.isString() && newData.val().length <= 40"},
                        "item": {".validate": "newData.isString() && newData.val().length <= 40"},
                        "x": {".validate": "newData.isNumber()"},
                        "y": {".validate": "newData.isNumber()"},
                        "floor": {".validate": "newData.isNumber() && (newData.val() === 0 || newData.val() === 1)"},
                        "flip": {".validate": "newData.isBoolean()"},
                        "placed": {".validate": "newData.isBoolean()"},
                        **NOTHING_ELSE,
                    },
                },
            },
            # The household calendar: plans any resident adds; any resident clears them.
            "calendar": {
                ".read": HM,
                "$id": {
                    ".write": f"({HM}) && ((!data.exists() && newData.child('by').val() === auth.uid) || !newData.exists())",
                    ".validate": "newData.hasChildren(['by', 'name', 'title', 'at', 'min'])",
                    "by": {".validate": "newData.isString()"},
                    "name": {".validate": name()},
                    "title": {".validate": text(60)},
                    "at": {".validate": "newData.isNumber() && newData.val() >= now - 86400000 && newData.val() <= now + 5184000000"},
                    "min": {".validate": "newData.isNumber() && newData.val() >= 5 && newData.val() <= 600"},
                    **NOTHING_ELSE,
                },
            },
            # Shared promises ("all of us study tonight"): residents join for themselves and mark their own as kept.
            # When everyone who joined kept it, the house lantern lights (worked out by the game).
            "promises": {
                ".read": HM,
                "$id": {
                    ".write": f"({HM}) && ((!data.exists() && newData.child('by').val() === auth.uid) || !newData.exists())",
                    ".validate": "newData.hasChildren(['by', 'name', 'title', 'day'])",
                    "by": {".validate": "newData.isString()"},
                    "name": {".validate": name()},
                    "title": {".validate": text(60)},
                    "day": {".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)"},
                    "who": {"$uid": {".write": f"$uid === auth.uid && ({HM})", ".validate": "newData.val() === true"}},
                    "kept": {"$uid": {".write": f"$uid === auth.uid && ({HM}) && data.parent().parent().child('who').child($uid).exists()", ".validate": "newData.val() === true"}},
                    **NOTHING_ELSE,
                },
            },
            # Voice inside the house (peer to peer): who has voice on, and the messages that connect two people.
            "voice": {
                ".read": f"({HM}) || ({visiting('$hh')})",
                "$uid": {
                    ".write": f"$uid === auth.uid && (({HM}) || ({visiting('$hh')}))",
                    ".validate": "newData.hasChildren(['at'])",
                    "at": {".validate": at_now()},
                    **NOTHING_ELSE,
                },
            },
            "signal": {
                "$to": {
                    ".read": "$to === auth.uid",
                    "$from": {
                        ".write": (
                            f"($from === auth.uid && (({HM}) || ({visiting('$hh')})) && {T}.child('households').child($hh).child('voice').child($to).exists()"
                            f" && !{blocked_by('$to')})"
                            f" || ($to === auth.uid && !newData.exists())"
                        ),
                        "$id": {
                            # I clear each message once I've read it.
                            ".write": "$to === auth.uid && !newData.exists()",
                            ".validate": "newData.hasChildren(['kind', 'data', 'at'])",
                            "kind": {".validate": "newData.val() === 'offer' || newData.val() === 'answer' || newData.val() === 'ice' || newData.val() === 'bye'"},
                            "data": {".validate": "newData.isString() && newData.val().length <= 12000"},
                            "at": {".validate": at_now()},
                            **NOTHING_ELSE,
                        },
                    },
                },
            },
            "invite": {
                ".read": HM,
                ".write": f"({HM}) || (!data.parent().child('info').exists() && newData.parent().child('info/founder').val() === auth.uid && {TM})",
                ".validate": "newData.hasChildren(['code'])",
                "code": {".validate": CODE},
                **NOTHING_ELSE,
            },
            "joinCodes": {"$uid": {".write": f"$uid === auth.uid && {TM}", ".validate": CODE}},
            "home": {
                ".read": f"({HM}) || ({visiting('$hh')})",
                ".write": HM,
                "$item": {
                    ".validate": "newData.hasChildren(['id', 'item', 'x', 'y', 'placed']) && newData.child('id').val() === $item",
                    "id": {".validate": "newData.isString() && newData.val().length <= 40"},
                    "item": {".validate": "newData.isString() && newData.val().length <= 40"},
                    "x": {".validate": "newData.isNumber()"},
                    "y": {".validate": "newData.isNumber()"},
                    "placed": {".validate": "newData.isBoolean()"},
                    **NOTHING_ELSE,
                },
            },
            "knocks": {
                ".read": HM,
                "$uid": {
                    ".read": "$uid === auth.uid",
                    ".write": f"($uid === auth.uid && {TM}) || (({HM}) && !newData.exists())",
                    ".validate": "newData.hasChildren(['name', 'at'])",
                    "name": {".validate": name()},
                    "at": {".validate": "newData.isNumber()"},
                    **NOTHING_ELSE,
                },
            },
            "visitors": {
                ".read": HM,
                "$uid": {
                    ".read": "$uid === auth.uid",
                    # The household lets someone in; the visitor can only end their own visit (when they walk out).
                    ".write": f"({HM}) || ($uid === auth.uid && !newData.exists())",
                    ".validate": "newData.hasChildren(['until'])",
                    # A visit lasts at most a day.
                    "until": {".validate": "newData.isNumber() && newData.val() <= now + 86400000"},
                    **NOTHING_ELSE,
                },
            },
            # Notes left in the mailbox: anyone in the town can post one (as themselves); the household reads and clears.
            "mail": {
                ".read": HM,
                "$id": {
                    ".write": f"(!data.exists() && newData.child('from').val() === auth.uid && {TM}) || (({HM}) && !newData.exists())",
                    ".validate": "newData.hasChildren(['from', 'name', 'text', 'at'])",
                    "from": {".validate": "newData.isString()"},
                    "name": {".validate": name()},
                    "text": {".validate": text(200)},
                    "at": {".validate": "newData.isNumber() && newData.val() <= now + 60000"},
                    # An invitation to a group session (its id), shown with an "I'm in" button.
                    "group": {".validate": "newData.isString() && newData.val().length <= 40"},
                    **NOTHING_ELSE,
                },
            },
            **NOTHING_ELSE,
        },
    },
    # The noticeboard: members pin notes as themselves; the writer or the owner takes them down.
    "notices": {
        ".read": TM,
        "$id": {
            ".write": f"(!data.exists() && newData.child('uid').val() === auth.uid && {TM}) || (!newData.exists() && (({TM}) && data.child('uid').val() === auth.uid || {MOD}))",
            ".validate": "newData.hasChildren(['uid', 'name', 'text', 'at'])",
            "uid": {".validate": "newData.isString()"},
            "name": {".validate": name()},
            "text": {".validate": text(200)},
            "at": {".validate": "newData.isNumber() && newData.val() <= now + 60000"},
            **NOTHING_ELSE,
        },
    },
    # The town chat, kept by day. Members with an account post as themselves, at most one message every 2 seconds
    # (chatAt/<uid> is set to `now` in the same write); the writer or a moderator takes a message down.
    "chat": {
        ".read": TM,
        "$day": {
            ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
            "$id": {
                ".write": (
                    f"(!data.exists() && newData.child('uid').val() === auth.uid && {TM} && {HAS_ACCOUNT}"
                    f" && (!{T}.child('silenced').child(auth.uid).exists() || {T}.child('silenced').child(auth.uid).val() <= now)"
                    f" && newData.parent().parent().parent().child('chatAt').child(auth.uid).val() === now)"
                    f" || (!newData.exists() && ((({TM}) && data.child('uid').val() === auth.uid) || {MOD}))"
                ),
                ".validate": "newData.hasChildren(['uid', 'name', 'text', 'at'])",
                "uid": {".validate": "newData.isString()"},
                "name": {".validate": name()},
                "text": {".validate": text(200)},
                "at": {".validate": at_now()},
                **NOTHING_ELSE,
            },
        },
    },
    "chatAt": {
        "$uid": {
            ".write": f"$uid === auth.uid && {TM}",
            ".validate": "newData.val() === now && (!data.exists() || now >= data.val() + 2000)",
        },
    },
    # Clubs: anyone starts one; members join and leave for themselves; the starter or a moderator closes it.
    "clubs": {
        ".read": TM,
        "$id": {
            ".write": f"(!data.exists() && newData.child('by').val() === auth.uid && {TM}) || (!newData.exists() && ((({TM}) && data.child('by').val() === auth.uid) || {MOD}))",
            ".validate": "newData.hasChildren(['by', 'name', 'title', 'at'])",
            "by": {".validate": "newData.isString()"},
            "name": {".validate": name()},
            "title": {".validate": text(40)},
            "about": {".validate": "newData.isString() && newData.val().length <= 120"},
            "meets": {".validate": "newData.isString() && newData.val().length <= 60"},
            "at": {".validate": at_now()},
            "members": {"$uid": {".write": f"$uid === auth.uid && {TM}", ".validate": "newData.val() === true"}},
            **NOTHING_ELSE,
        },
    },
    # Study stamps: stamps/<to>/<from>/<day>, one a day from each person, after studying together. The receiver can
    # quietly say no (remove it); a block stops them.
    "stamps": {
        ".read": TM,
        "$to": {
            "$from": {
                "$day": {
                    ".write": f"($from === auth.uid && $to !== $from && {TM} && {T}.child('members').child($to).exists() && !{blocked_by('$to')} && !data.exists()) || ($to === auth.uid && !newData.exists())",
                    ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) && newData.hasChildren(['name', 'at'])",
                    "name": {".validate": name()},
                    "what": {".validate": "newData.isString() && newData.val().length <= 40"},
                    "at": {".validate": at_now()},
                    **NOTHING_ELSE,
                },
            },
        },
    },
    # Events on the noticeboard (a quiz night, a walk, a festival): within 30 days; people say "going" for themselves.
    "events": {
        ".read": TM,
        "$id": {
            ".write": f"(!data.exists() && newData.child('by').val() === auth.uid && {TM}) || (!newData.exists() && ((({TM}) && data.child('by').val() === auth.uid) || {MOD}))",
            ".validate": "newData.hasChildren(['by', 'name', 'title', 'at'])",
            "by": {".validate": "newData.isString()"},
            "name": {".validate": name()},
            "title": {".validate": text(60)},
            "place": {".validate": "newData.isString() && newData.val().length <= 40"},
            "club": {".validate": "newData.isString() && newData.val().length <= 40"},
            "at": {".validate": "newData.isNumber() && newData.val() >= now - 3600000 && newData.val() <= now + 2592000000"},
            "going": {"$uid": {".write": f"$uid === auth.uid && {TM}", ".validate": "newData.val() === true"}},
            **NOTHING_ELSE,
        },
    },
    # Group sessions planned on the noticeboard for the library's long table. Members plan them as themselves and say
    # "I'm in" for themselves; the planner or the owner cancels one.
    "groups": {
        ".read": TM,
        "$id": {
            ".write": f"(!data.exists() && newData.child('by').val() === auth.uid && {TM}) || (!newData.exists() && (({TM}) && data.child('by').val() === auth.uid || {OWNER}))",
            ".validate": "newData.hasChildren(['by', 'name', 'title', 'at', 'min'])",
            "by": {".validate": "newData.isString()"},
            "name": {".validate": name()},
            "title": {".validate": text(60)},
            # Starts within the next week (or a little in the past, for clocks that run behind).
            "at": {".validate": "newData.isNumber() && newData.val() >= now - 3600000 && newData.val() <= now + 604800000"},
            "min": {".validate": "newData.isNumber() && newData.val() >= 5 && newData.val() <= 180"},
            # Held at the campfire on the shore instead of the long table, for up to `seats` people.
            "place": {".validate": "newData.val() === 'campfire'"},
            "seats": {".validate": "newData.isNumber() && newData.val() >= 2 && newData.val() <= 8"},
            "going": {
                "$uid": {
                    ".write": f"$uid === auth.uid && {TM}",
                    ".validate": "newData.val() === true",
                },
            },
            **NOTHING_ELSE,
        },
    },
    # The library's quiet hour: members sign up for today's (8 to 9 pm, their clock), as themselves.
    # The town jar: coins each member put in this week (only ever more, at most 1000).
    "jar": {
        ".read": TM,
        "$week": {
            ".validate": "$week.matches(/^[0-9]{4}-W[0-9]{2}$/)",
            "$uid": {
                ".write": f"$uid === auth.uid && {TM}",
                ".validate": "newData.isNumber() && newData.val() % 1 === 0 && newData.val() > 0 && newData.val() <= 1000 && (!data.exists() || newData.val() > data.val())",
            },
        },
    },
    "quiet": {
        ".read": TM,
        "$day": {
            ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
            "$uid": {
                ".write": f"$uid === auth.uid && {TM}",
                ".validate": "newData.val() === true",
            },
        },
    },
    # The garden pond: a lily for each finished garden session, today only, written by its owner.
    "lilies": {
        ".read": TM,
        "$day": {
            ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
            "$uid": {
                "$lily": {
                    ".write": f"$uid === auth.uid && {TM} && !data.exists()",
                    ".validate": "newData.hasChildren(['name', 'subject', 'min', 'at'])",
                    "name": {".validate": name()},
                    "subject": {".validate": "newData.isString() && newData.val().length <= 40"},
                    "min": {".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 180"},
                    "at": {".validate": "newData.isNumber() && newData.val() <= now + 60000"},
                    **NOTHING_ELSE,
                },
            },
        },
    },
    # Starwatch Hill: a star for each finished focus session, written by its owner; kept by day ("last night's sky").
    "stars": {
        ".read": TM,
        "$day": {
            ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
            "$uid": {
                "$star": {
                    ".write": f"$uid === auth.uid && {TM} && (!data.exists() || !newData.exists())",
                    ".validate": "newData.hasChildren(['name', 'subject', 'min', 'at'])",
                    "name": {".validate": name()},
                    "subject": {".validate": "newData.isString() && newData.val().length <= 40"},
                    "min": {".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 240"},
                    "at": {".validate": "newData.isNumber() && newData.val() <= now + 60000"},
                    **NOTHING_ELSE,
                },
            },
        },
    },
    # Paper lanterns from Campfire Night: one per member a day, as themselves; they or the owner take it down.
    "lanterns": {
        ".read": TM,
        "$day": {
            ".validate": "$day.matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)",
            "$uid": {
                ".write": f"($uid === auth.uid && {TM} && !data.exists()) || (!newData.exists() && (($uid === auth.uid && {TM}) || {OWNER}))",
                ".validate": "newData.hasChildren(['name', 'text', 'color', 'group', 'at'])",
                "name": {".validate": name()},
                "text": {".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 60"},
                "color": {".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 4"},
                "group": {".validate": "newData.isString() && newData.val().length <= 40"},
                "at": {".validate": "newData.isNumber() && newData.val() <= now + 60000"},
                **NOTHING_ELSE,
            },
        },
    },
    # Library tables: one shared study timer each. Started by whoever sits down first; any member may restart it.
    "tables": {
        ".read": TM,
        "$table": {
            ".write": TM,
            # t0..t99: the town's shared tables; h<household>: a house's one shared timer.
            ".validate": "$table.matches(/^(t[0-9]{1,2}|h[a-z0-9]{8})$/) && newData.hasChildren(['by', 'name', 'startedAt', 'endsAt']) && newData.child('by').val() === auth.uid",
            "by": {".validate": "newData.isString()"},
            "name": {".validate": name()},
            "startedAt": {".validate": "newData.isNumber()"},
            # At most three hours ahead (the longest session).
            "endsAt": {".validate": "newData.isNumber() && newData.val() <= now + 10800000"},
            **NOTHING_ELSE,
        },
    },
    "players": {
        ".read": TM,
        "$uid": {
            ".write": f"$uid === auth.uid && {TM}",
            "profile": {
                "name": {".validate": name()},
                "photo": {".validate": "newData.isString() && newData.val().length <= 500"},
                "look": {".validate": "newData.hasChildren()"},
                **NOTHING_ELSE,
            },
            "presence": {
                "online": {".validate": "newData.isBoolean()"},
                "lastSeen": {".validate": "newData.isNumber()"},
                "place": {".validate": "newData.isString() && newData.val().length <= 60"},
                **NOTHING_ELSE,
            },
            # My focus minutes on my latest study day and in my latest week (lit windows, the town goal).
            "today": {
                ".validate": "newData.hasChildren(['day', 'minutes'])",
                "day": {".validate": "newData.isString() && newData.val().length <= 10"},
                "minutes": {".validate": MINUTES},
                **NOTHING_ELSE,
            },
            "week": {
                ".validate": "newData.hasChildren(['id', 'minutes'])",
                "id": {".validate": "newData.isString() && newData.val().length <= 10"},
                "minutes": {".validate": MINUTES},
                **NOTHING_ELSE,
            },
            **NOTHING_ELSE,
        },
    },
    "here": {
        "$place": {
            ".read": place_ok,
            ".validate": "$place.matches(/^(street|library|cafe|hub|park|garden|house-[A-Za-z0-9_-]{1,40})$/)",
            "$uid": {
                ".write": f"$uid === auth.uid && {place_ok}",
                "pose": {".validate": "newData.hasChildren(['scene', 'x', 'y'])"},
                "say": {
                    ".validate": "newData.hasChildren(['text', 'at'])",
                    "text": {".validate": "newData.isString() && newData.val().length <= 80"},
                    "at": {".validate": "newData.isNumber()"},
                    **NOTHING_ELSE,
                },
                **NOTHING_ELSE,
            },
        },
    },
    **NOTHING_ELSE,
}

rules = {
    "rules": {
        **legacy,
        "users": {
            "$uid": {
                ".read": "$uid === auth.uid",
                ".write": "$uid === auth.uid",
                "town": {".validate": "newData.isString() && newData.val().length <= 40"},
                "household": {".validate": "newData.isString() && newData.val().length <= 40"},
                **NOTHING_ELSE,
            }
        },
        # My account: name and settings that follow me to every device.
        "accounts": {
            "$uid": {
                ".read": "$uid === auth.uid",
                ".write": "$uid === auth.uid && newData.exists()",
                ".validate": "newData.hasChildren(['name', 'createdAt'])",
                "name": {".validate": name()},
                "createdAt": {".validate": "newData.isNumber() && (!data.exists() || newData.val() === data.val())"},
                "settings": {
                    "bubbles": {".validate": "newData.isBoolean()"},
                    "voice": {".validate": "newData.isBoolean()"},
                    "muted": {"$other": {".validate": "newData.val() === true"}},
                    **NOTHING_ELSE,
                },
                **NOTHING_ELSE,
            }
        },
        # My game save (coins, progress, items), so it follows my account instead of one browser.
        "saves": {
            "$uid": {
                ".read": "$uid === auth.uid",
                ".write": "$uid === auth.uid",
                ".validate": "newData.hasChild('version')",
            }
        },
        # What other players see of me anywhere in the world (friends list, chat names).
        "profiles": {
            ".read": SIGNED,
            "$uid": {
                ".write": "$uid === auth.uid",
                ".validate": "newData.hasChildren(['name'])",
                "name": {".validate": name()},
                "look": {".validate": "newData.hasChildren()"},
                "town": {".validate": "newData.isString() && newData.val().length <= 40"},
                **NOTHING_ELSE,
            }
        },
        # Friend requests: friendReqs/<to>/<from>. Only from players with an account,
        # never to someone who blocked you. The receiver accepts (writes friends both ways) or declines.
        "friendReqs": {
            "$to": {
                ".read": "$to === auth.uid",
                "$from": {
                    ".read": "$from === auth.uid",
                    ".write": (
                        f"($from === auth.uid && newData.exists() && !data.exists() && $to !== $from && {HAS_ACCOUNT}"
                        f" && !{blocked_by('$to')} && !{friends_with('$to')})"
                        f" || (!newData.exists() && ($from === auth.uid || $to === auth.uid))"
                    ),
                    ".validate": "newData.hasChildren(['name', 'at'])",
                    "name": {".validate": name()},
                    "at": {".validate": at_now()},
                    **NOTHING_ELSE,
                },
            }
        },
        "friends": {
            "$uid": {
                ".read": "$uid === auth.uid",
                "$other": {
                    # Accepting writes both sides at once, against the request the other player sent me;
                    # either friend can end it (both sides).
                    ".write": (
                        "(newData.val() === true && !data.exists() && ("
                        "($uid === auth.uid && root.child('friendReqs').child(auth.uid).child($other).exists()) || "
                        "($other === auth.uid && root.child('friendReqs').child(auth.uid).child($uid).exists())))"
                        " || (!newData.exists() && ($uid === auth.uid || $other === auth.uid))"
                    ),
                    ".validate": "newData.val() === true",
                },
            }
        },
        # Blocks are private: only I see who I blocked. A block stops requests, messages, invites and voice from them.
        "blocks": {"$uid": {".read": "$uid === auth.uid", "$other": {".write": "$uid === auth.uid", ".validate": "newData.val() === true"}}},
        # Private chats between two friends: dms/<uidA>_<uidB>/<id>. Either friend reads; you post as yourself while you
        # are still friends and not blocked, at most one message a second; you can take back your own message.
        "dms": {
            "$pair": {
                ".read": "$pair.beginsWith(auth.uid + '_') || $pair.endsWith('_' + auth.uid)",
                ".validate": "$pair.matches(/^[A-Za-z0-9]{1,128}_[A-Za-z0-9]{1,128}$/)",
                "$id": {
                    ".write": (
                        "(!data.exists() && newData.child('from').val() === auth.uid"
                        " && ($pair.beginsWith(auth.uid + '_') || $pair.endsWith('_' + auth.uid))"
                        f" && {friends_with("$pair.replace(auth.uid, '').replace('_', '')")}"
                        f" && !{blocked_by("$pair.replace(auth.uid, '').replace('_', '')")}"
                        " && newData.parent().parent().parent().child('dmAt').child(auth.uid).val() === now)"
                        " || (!newData.exists() && data.child('from').val() === auth.uid)"
                    ),
                    ".validate": "newData.hasChildren(['from', 'text', 'at'])",
                    "from": {".validate": "newData.isString()"},
                    "text": {".validate": text(500)},
                    "at": {".validate": at_now()},
                    **NOTHING_ELSE,
                },
            }
        },
        "dmAt": {"$uid": {".write": "$uid === auth.uid", ".validate": "newData.val() === now && (!data.exists() || now >= data.val() + 1000)"}},
        # "You have a new message": inbox/<me>/<friend> = when they last wrote. Friends write it; I clear it.
        "inbox": {
            "$uid": {
                ".read": "$uid === auth.uid",
                "$from": {
                    ".write": f"($from === auth.uid && newData.exists() && root.child('friends').child($uid).child(auth.uid).exists() && !{blocked_by('$uid')}) || ($uid === auth.uid && !newData.exists())",
                    ".validate": at_now(),
                },
            }
        },
        # Reports go to the moderators (read in the console); a player can file one but never read them back.
        "reports": {
            "$id": {
                ".write": "auth != null && !data.exists() && newData.child('by').val() === auth.uid",
                ".validate": "newData.hasChildren(['by', 'about', 'where', 'why', 'at'])",
                "by": {".validate": "newData.isString()"},
                "about": {".validate": "newData.isString() && newData.val().length <= 128"},
                "where": {".validate": "newData.isString() && newData.val().length <= 120"},
                "why": {".validate": text(300)},
                "at": {".validate": at_now()},
                **NOTHING_ELSE,
            }
        },
        # The list of towns to pick from; each town's owner keeps its entry.
        "directory": {
            ".read": SIGNED,
            "$town": {
                ".write": f"auth != null && root.child('towns').child($town).child('info/owner').val() === auth.uid",
                ".validate": "newData.hasChildren(['name', 'open'])",
                "name": {".validate": name()},
                "open": {".validate": "newData.isBoolean()"},
                "about": {".validate": "newData.isString() && newData.val().length <= 120"},
                **NOTHING_ELSE,
            }
        },
        # Who may start a town: set by hand in the console, never by the game.
        "makers": {"$uid": {".read": "$uid === auth.uid", ".write": False}},
        "towns": {"$town": {".validate": "$town.matches(/^[A-Za-z0-9_-]{4,40}$/)", **town}},
    }
}

out = pathlib.Path(__file__).resolve().parent.parent / "database.rules.json"
out.write_text(json.dumps(rules, indent=2) + "\n", encoding="utf-8", newline="\n")
print("wrote", out)
