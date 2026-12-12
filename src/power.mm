#include <napi.h>
#import <Foundation/Foundation.h>
#include <IOKit/IOKitLib.h>
#include <memory>

Napi::Value ThermalState(const Napi::CallbackInfo &info) {
    @autoreleasepool {
        return Napi::Number::New(info.Env(), NSProcessInfo.processInfo.thermalState);
    }
}

// IOReport is optional and has no public user-space headers.
extern "C" {
__attribute__((weak_import)) CFMutableDictionaryRef IOReportCopyChannelsInGroup(
    CFStringRef, CFStringRef, uint64_t, uint64_t, uint64_t);
__attribute__((weak_import)) CFTypeRef IOReportCreateSubscription(
    void *, CFMutableDictionaryRef, CFMutableDictionaryRef *, uint64_t, CFTypeRef);
__attribute__((weak_import)) CFDictionaryRef IOReportCreateSamples(CFTypeRef, CFMutableDictionaryRef, CFTypeRef);
__attribute__((weak_import)) CFStringRef IOReportChannelGetUnitLabel(CFDictionaryRef);
__attribute__((weak_import)) int64_t IOReportSimpleGetIntegerValue(CFDictionaryRef, int);
}

static NSDictionary *ClpcChannel() {
    auto driver = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleCLPC"));
    if (!driver) return nil;
    NSString *bundle = CFBridgingRelease(IORegistryEntryCreateCFProperty(driver, CFSTR("CFBundleIdentifier"), nullptr, 0));
    uint64_t entry;
    auto status = IORegistryEntryGetRegistryEntryID(driver, &entry);
    IOObjectRelease(driver);
    if (status != KERN_SUCCESS || !bundle) return nil;

    // macOS 27: aggregate ANE energy is report 24, with a driver-specific low word.
    // Hardware IDs: https://github.com/vladkens/macmon/blob/6ebbd71c2930f1b9a25a68eaf857dfd134ade606/src/clpc.rs
    NSDictionary<NSString *, NSNumber *> *keys = @{
        @"com.apple.driver.AppleT6000CLPCv3": @0x9aaa17f8u,
        @"com.apple.driver.AppleT6002CLPC": @0x14d5a574u,
        @"com.apple.driver.AppleT6020CLPC": @0x7415fb0fu,
        @"com.apple.driver.AppleT6022CLPC": @0x3c097307u,
        @"com.apple.driver.AppleT6030CLPC": @0xb8990c38u,
        @"com.apple.driver.AppleT6031CLPC": @0x313a3be1u,
        @"com.apple.driver.AppleT6032CLPC": @0x63dc8e25u,
        @"com.apple.driver.AppleT6041CLPC": @0x7849fb5cu,
        @"com.apple.driver.AppleT6050CLPC": @0x8c0f1c59u,
        @"com.apple.driver.AppleT6050dCLPC": @0x188bd883u,
        @"com.apple.driver.AppleT8103CLPCv3": @0x0667fb81u,
        @"com.apple.driver.AppleT8112CLPC": @0xea089c36u,
        @"com.apple.driver.AppleT8122CLPC": @0x960afe2fu,
        @"com.apple.driver.AppleT8132CLPC": @0x1ff4a9ecu,
        @"com.apple.driver.AppleT8140CLPC": @0x569d941bu,
        @"com.apple.driver.AppleT8142CLPC": @0xbc5efdf0u,
        @"com.apple.driver.AppleT8152CLPC": @0x9380c6bbu,
    };
    NSNumber *key = keys[bundle];
    if (!key) return nil;
    uint64_t report = (uint64_t(24) << 32) | key.unsignedIntValue;
    return @{
        @"DriverID": @(entry), @"DriverName": @"AppleCLPC", @"ChannelName": @"ANE",
        @"IOReportGroupName": @"CLPC", @"IOReportSubGroupName": @"Energy Counters",
        @"IOReportChannelInfo": @{@"IOReportChannelUnit": @216173288919924736LL}, // nJ
        @"LegendChannel": @[@(report), @4295098369LL, @"ANE"], // single scalar
    };
}

static NSMutableArray *AneChannels() {
    auto channels = [NSMutableArray array];
    auto version = NSProcessInfo.processInfo.operatingSystemVersion.majorVersion;
    // Energy Model counters can stay frozen on macOS 27, even under load.
    if (version == 27) {
        NSDictionary *channel = ClpcChannel();
        if (channel) [channels addObject:channel];
    } else if (version < 27 && IOReportCopyChannelsInGroup) {
        NSDictionary *group = CFBridgingRelease(IOReportCopyChannelsInGroup(CFSTR("Energy Model"), nullptr, 0, 0, 0));
        for (NSDictionary *channel in group[@"IOReportChannels"]) {
            if ([channel[@"ChannelName"] hasPrefix:@"ANE"]) [channels addObject:channel];
        }
    }
    return channels;
}

Napi::Value CreateAneEnergyReader(const Napi::CallbackInfo &info) {
    @autoreleasepool {
        if (!IOReportCreateSubscription || !IOReportCreateSamples ||
            !IOReportChannelGetUnitLabel || !IOReportSimpleGetIntegerValue) return info.Env().Null();
        NSMutableArray *channels = AneChannels();
        if (!channels.count) return info.Env().Null();
        NSMutableDictionary *desired = [@{@"IOReportChannels": channels} mutableCopy];
        CFMutableDictionaryRef subscribed = nullptr;
        std::unique_ptr<const void, decltype(&CFRelease)> subscription(IOReportCreateSubscription(
            nullptr, (__bridge CFMutableDictionaryRef)desired, &subscribed, 0, nullptr), CFRelease);
        NSMutableDictionary *active = CFBridgingRelease(subscribed);
        if (!subscription || [active[@"IOReportChannels"] count] != channels.count) return info.Env().Null();

        return Napi::Function::New(info.Env(), [subscription = std::move(subscription), active](
            const Napi::CallbackInfo &call) -> Napi::Value {
            @autoreleasepool {
                NSDictionary *sample = CFBridgingRelease(IOReportCreateSamples(
                    subscription.get(), (__bridge CFMutableDictionaryRef)active, nullptr));
                NSArray *readings = sample[@"IOReportChannels"];
                if (readings.count != [active[@"IOReportChannels"] count]) {
                    throw Napi::Error::New(call.Env(), "Missing Neural Engine energy counters");
                }
                double joules = 0;
                for (NSDictionary *reading in readings) {
                    auto channel = (__bridge CFDictionaryRef)reading;
                    auto value = IOReportSimpleGetIntegerValue(channel, 0);
                    if (value < 0) throw Napi::Error::New(call.Env(), "Invalid Neural Engine energy");
                    NSString *unit = (__bridge NSString *)IOReportChannelGetUnitLabel(channel);
                    if ([unit isEqual:@"mJ"]) joules += value / 1e3;
                    else if ([unit isEqual:@"uJ"] || [unit isEqual:@"\u00b5J"]) joules += value / 1e6;
                    else if ([unit isEqual:@"nJ"]) joules += value / 1e9;
                    else throw Napi::Error::New(call.Env(), "Unknown Neural Engine energy unit");
                }
                return Napi::Number::New(call.Env(), joules);
            }
        });
    }
}
