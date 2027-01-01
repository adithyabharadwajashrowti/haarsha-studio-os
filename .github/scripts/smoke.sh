#!/bin/bash
# Opens the built app on a virtual Android phone and checks it works: the sign-in screen appears, the invite screen
# opens, and a sign-in with an account that does not exist reaches the studio's server and is refused. No account
# or data is created. Screenshots, the screen text and the phone log are kept as build artifacts.
set -u
APK=$1; OUT=smoke; mkdir -p $OUT; PKG=com.haarsha.haarsha_chat; fail=0
shot() { adb exec-out screencap -p > $OUT/$1.png; rm -f $OUT/$1.xml; adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml > $OUT/$1.dump.txt 2>&1; adb pull /sdcard/ui.xml $OUT/$1.xml >/dev/null 2>&1 || touch $OUT/$1.xml
  # when the screen text can't be read (the phone is busy), read the screenshot instead
  [ -s $OUT/$1.xml ] || { tesseract $OUT/$1.png - 2>/dev/null | tr -s '\n' ' ' | sed 's/"/ /g; s/^/<ocr text="/; s/$/"\/>/' > $OUT/$1.xml; }; }
has() { grep -qi "$2" $OUT/$1.xml && echo "PASS  $3" || { echo "FAIL  $3 (on screen: $(adb shell dumpsys window | grep -m1 mCurrentFocus | tr -s " "); text: $(grep -oE '(text|content-desc)="[^"]+"' $OUT/$1.xml | head -8 | tr "\n" " "))"; fail=1; }; }
tap() { read -r X Y < <(python3 .github/scripts/tap.py $OUT/$1.xml "$2") && adb shell input tap $X $Y; }
adb install -r "$APK" || { echo "FAIL  the app installs"; exit 1; }
echo "PASS  the app installs"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS 2>/dev/null
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
for i in $(seq 1 30); do sleep 2; shot 1-open; grep -qi "Sign in" $OUT/1-open.xml && break; done
has 1-open "Haarsha Architects" "the app opens on the studio's sign-in screen"
has 1-open "I have an invite code" "…with the invite button"
tap 1-open "I have an invite code"; sleep 4; shot 2-invite
has 2-invite "Join with an invite" "the invite screen opens"
adb shell input keyevent KEYCODE_BACK; sleep 3; shot 3-back
has 3-back "Sign in" "back returns to sign-in"
# a sign-in with an address that cannot exist (example.invalid): proves the app reaches Supabase; nothing is created
tap 3-back "#edit1" && adb shell input text "smoke.test@example.invalid" || { echo "FAIL  the email box is on screen"; fail=1; }
tap 3-back "#edit2" && adb shell input text "not-a-real-password-1" || { echo "FAIL  the password box is on screen"; fail=1; }
sleep 1; shot 4-filled
echo "screen before sign-in: $(grep -oE '(text|content-desc)="[^"]+"' $OUT/4-filled.xml | head -12 | tr "\n" " ")"
adb shell input keyevent KEYCODE_ENTER   # the password box submits the sign-in
for i in $(seq 1 10); do sleep 1; shot 5-refused; grep -qi "Invalid login\|No connection\|went wrong" $OUT/5-refused.xml && break; done
echo "screen after sign-in: $(cat $OUT/5-refused.dump.txt | tail -1) | $(grep -oE '(text|content-desc)="[^"]+"' $OUT/5-refused.xml | head -15 | tr "\n" " ")"
grep -qi "Invalid login" $OUT/5-refused.xml && echo "PASS  a wrong sign-in reaches the studio's server and is refused (\"Invalid login credentials\")" || { echo "FAIL  a wrong sign-in reaches the studio's server and is refused (text: $(grep -o 'text="[^"]\+"' $OUT/5-refused.xml | head -8 | tr "\n" " "))"; fail=1; }
adb logcat -d > $OUT/logcat.txt
if grep -q "FATAL EXCEPTION" $OUT/logcat.txt; then echo "FAIL  no crash in the phone log"; fail=1; else echo "PASS  no crash in the phone log"; fi
grep -i "flutter" $OUT/logcat.txt | grep -iE "error|exception" | head -20 > $OUT/flutter-errors.txt
[ -s $OUT/flutter-errors.txt ] && { echo "NOTE  Flutter logged errors (see flutter-errors.txt):"; cat $OUT/flutter-errors.txt; }
exit $fail
