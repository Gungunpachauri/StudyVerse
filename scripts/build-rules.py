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
    "banned": {".read": TM, "$uid": {".write": OWNER, ".validate": "newData.val() === true"}},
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
                        # joining: with the household's current code
                        f"({T}.child('households').child($hh).child('invite/code').exists() && newData.parent().parent().child('joinCodes').child($uid).val() === {T}.child('households').child($hh).child('invite/code').val())"
                        f")))) || ({OWNER} && !newData.exists())"
                    ),
                    # Joining a household also points my town membership at it, in the same write.
                    ".validate": "newData.val() === true && newData.parent().parent().parent().parent().child('members').child($uid).child('household').val() === $hh",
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
            ".write": f"(!data.exists() && newData.child('uid').val() === auth.uid && {TM}) || (!newData.exists() && (({TM}) && data.child('uid').val() === auth.uid || {OWNER}))",
            ".validate": "newData.hasChildren(['uid', 'name', 'text', 'at'])",
            "uid": {".validate": "newData.isString()"},
            "name": {".validate": name()},
            "text": {".validate": text(200)},
            "at": {".validate": "newData.isNumber() && newData.val() <= now + 60000"},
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
        # Who may start a town: set by hand in the console, never by the game.
        "makers": {"$uid": {".read": "$uid === auth.uid", ".write": False}},
        "towns": {"$town": {".validate": "$town.matches(/^[A-Za-z0-9_-]{4,40}$/)", **town}},
    }
}

out = pathlib.Path(__file__).resolve().parent.parent / "database.rules.json"
out.write_text(json.dumps(rules, indent=2) + "\n", encoding="utf-8", newline="\n")
print("wrote", out)
