"""Uses the add-on in a real Thunderbird as a person does, and keeps pictures. Usage: real.py THUNDERBIRD XPI OUT"""
import subprocess
import sys
import time
from pathlib import Path

from marionette_driver.addons import Addons
from marionette_driver.marionette import Marionette

binary, xpi, out = sys.argv[1], str(Path(sys.argv[2]).resolve()), Path(sys.argv[3])
out.mkdir(exist_ok=True)
here = Path(__file__).parent.resolve()
prefs = {
    "mail.provider.suppress_dialog_on_startup": True, "mail.spotlight.firstRunDone": True, "mail.winsearch.firstRunDone": True,
    "mailnews.start_page.override_url": "", "mailnews.start_page.url": "", "app.donation.eoy.version.viewed": 999,
    "mail.shell.checkDefaultClient": False, "datareporting.policy.dataSubmissionEnabled": False, "mail.rights.version": 1,
    "extensions.autoDisableScopes": 0, "mail.inappnotifications.enabled": False,
}
m = Marionette(bin=binary, prefs=prefs, app="fxdesktop", gecko_log=str(out / "gecko.log"))
m.start_session()
m.timeout.script = 30


def shot(name):
    subprocess.run(["import", "-window", "root", str(out / f"{name}.png")], check=True)


def key(*keys):
    subprocess.run(["xdotool", "key", *keys], check=True)
    time.sleep(0.4)


def click(x, y, times=1):
    subprocess.run(["xdotool", "mousemove", str(x), str(y), "click", "--repeat", str(times), "1"], check=True)
    time.sleep(0.4)


BUTTON = "software-cost_skiptherest_com-messageDisplayAction-toolbarbutton"
with m.using_context("chrome"):
    print("Thunderbird", m.session_capabilities["browserVersion"])
    Addons(m).install(xpi, temp=True)
    time.sleep(3)
    for mail in ("renewal", "friend"):
        m.execute_script("""
            const { MailUtils } = ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
            const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
            file.initWithPath(arguments[0]);
            MailUtils.openEMLFile(window, file, Services.io.newFileURI(file));
        """, script_args=(str(here / f"{mail}.eml"),))
        time.sleep(5)
        shot(f"{mail}-0-mail")
        there = m.execute_script("""
            window.focus();
            const b = document.getElementById("tabmail").currentAboutMessage.document.getElementById(arguments[0]);
            if (b) b.click();
            return b ? b.label : null;
        """, script_args=(BUTTON,))
        print(mail, "button:", there)
        assert there == "What does it cost?"
        time.sleep(3)
        shot(f"{mail}-1-open")
        if mail == "renewal":
            click(930, 265, 3)
            key("7")
            click(1097, 265)
            time.sleep(5)
            shot(f"{mail}-2-answer")
        key("Escape")
        m.execute_script('document.getElementById("tabmail").closeTab();')
        time.sleep(1)
try:
    m.quit()
except Exception as e:  # the pictures are what counts
    print("quit:", str(e)[:100])
