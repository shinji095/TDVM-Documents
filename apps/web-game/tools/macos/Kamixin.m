#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface Kamixin : NSObject <NSApplicationDelegate, WKNavigationDelegate>
@property(nonatomic, strong) NSWindow *window;
@property(nonatomic, strong) WKWebView *field;
@end

@implementation Kamixin

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSMenu *bar = [NSMenu new];
    NSMenuItem *appItem = [bar addItemWithTitle:@"Kamixin" action:NULL keyEquivalent:@""];
    NSMenu *menu = [NSMenu new];
    [menu addItemWithTitle:@"Về màn hình đầu" action:@selector(startGame:) keyEquivalent:@"r"].target = self;
    [menu addItem:[NSMenuItem separatorItem]];
    [menu addItemWithTitle:@"Thoát Kamixin" action:@selector(terminate:) keyEquivalent:@"q"];
    appItem.submenu = menu;
    NSApp.mainMenu = bar;

    NSRect frame = NSMakeRect(0, 0, 1100, 700);
    NSRect desktop = NSScreen.mainScreen.visibleFrame;
    frame.size.width = MIN(frame.size.width, desktop.size.width * .94);
    frame.size.height = MIN(frame.size.height, desktop.size.height * .88);
    self.window = [[NSWindow alloc] initWithContentRect:frame
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                  NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"Kamixin · Đoạt quân kỳ";
    self.window.contentMinSize = NSMakeSize(520, 400);
    self.window.releasedWhenClosed = NO;

    self.field = [[WKWebView alloc] initWithFrame:frame configuration:[WKWebViewConfiguration new]];
    self.field.navigationDelegate = self;
    self.field.allowsBackForwardNavigationGestures = NO;
    self.window.contentView = self.field;
    [self.window center];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    [self startGame:nil];
}

- (void)startGame:(id)sender {
    NSURL *file = [NSBundle.mainBundle URLForResource:@"battle" withExtension:@"html"];
    NSError *error = nil;
    NSString *page = file ? [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:&error] : nil;
    if (!page) {
        [self showError:error.localizedDescription ?: @"Thiếu dữ liệu trận đấu trong ứng dụng."];
        return;
    }
    [self.field loadHTMLString:page baseURL:nil];
}

- (void)showError:(NSString *)reason {
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"Chưa mở được chiến trường";
    alert.informativeText = reason;
    [alert addButtonWithTitle:@"Thử lại"];
    [alert addButtonWithTitle:@"Đóng"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        if (response == NSAlertFirstButtonReturn) [self startGame:nil];
    }];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled) [self showError:error.localizedDescription];
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    [self showError:@"Phần hiển thị trận đấu đã dừng."];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }
@end

int main(void) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        __attribute__((objc_precise_lifetime)) Kamixin *game = [Kamixin new];
        app.delegate = game;
        [app run];
    }
    return 0;
}
